const express = require('express');
const router = express.Router();
const Shipment = require('../Models/ShipmentsModel');
const ShipmentStatus = require('../Models/ShipmentStatusModel');
const User = require('../Models/UserModel');

// ✅ CORRECT IMPORT - Check file path aur function names
const { authenticate, authorize } = require('../Middleware/Auth');

// ✅ Apply middleware to ALL admin routes
router.use(authenticate); // First authenticate
router.use(authorize('admin')); // Then check if admin

// ============ DASHBOARD STATS ============
router.get('/dashboard/stats', async (req, res) => {
  try {
    const totalShipments = await Shipment.countDocuments();

    const activeDeliveries = await Shipment.countDocuments({
      status: { $in: ['in_transit', 'out_for_delivery'] },
    });

    const delivered = await Shipment.countDocuments({ status: 'delivered' });
    const cancelled = await Shipment.countDocuments({ status: 'cancelled' });

    // Revenue this month
    const startOfMonth = new Date(
      new Date().getFullYear(),
      new Date().getMonth(),
      1,
    );

    const revenueThisMonth = await Shipment.aggregate([
      {
        $match: {
          'payment.status': 'completed',
          'payment.paidAt': { $gte: startOfMonth },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$pricing.total' },
        },
      },
    ]);

    // Recent shipments
    const recentShipments = await Shipment.find()
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('assignedTo', 'name phone')
      .select(
        'trackingCode sender.name sender.address.city receiver.name receiver.address.city pricing.total status',
      );

    res.status(200).json({
      success: true,
      data: {
        stats: {
          totalShipments,
          activeDeliveries,
          delivered,
          cancelled,
        },
        revenue: {
          thisMonth: revenueThisMonth[0]?.total || 0,
        },
        recentShipments,
      },
    });
  } catch (error) {
    console.error('Dashboard Stats Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard stats',
      error: error.message,
    });
  }
});

// ============ GET ALL SHIPMENTS ============
router.get('/shipments', async (req, res) => {
  try {
    const { status, search, page = 1, limit = 20 } = req.query;

    const filter = {};
    if (status && status !== 'all') {
      filter.status = status;
    }

    if (search) {
      filter.$or = [
        { trackingCode: { $regex: search, $options: 'i' } },
        { 'sender.name': { $regex: search, $options: 'i' } },
        { 'receiver.name': { $regex: search, $options: 'i' } },
      ];
    }

    const skip = (page - 1) * limit;

    const shipments = await Shipment.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('assignedTo', 'name phone email');

    const total = await Shipment.countDocuments(filter);

    res.status(200).json({
      success: true,
      data: {
        shipments,
        pagination: {
          total,
          page: parseInt(page),
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error('Get Shipments Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch shipments',
      error: error.message,
    });
  }
});

// ============ GET SINGLE SHIPMENT ============
router.get('/shipments/:id', async (req, res) => {
  try {
    const shipment = await Shipment.findById(req.params.id)
      .populate('assignedTo', 'name phone email')
      .populate('createdBy', 'name email');

    if (!shipment) {
      return res.status(404).json({
        success: false,
        message: 'Shipment not found',
      });
    }

    res.status(200).json({
      success: true,
      data: shipment,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch shipment',
      error: error.message,
    });
  }
});

// ============ ASSIGN DELIVERY BOY ============
router.post('/shipments/:id/assign', async (req, res) => {
  try {
    const { deliveryBoyId } = req.body;

    if (!deliveryBoyId) {
      return res.status(400).json({
        success: false,
        message: 'Delivery boy ID is required',
      });
    }

    // Check if delivery boy exists
    const deliveryBoy = await User.findById(deliveryBoyId);
    if (
      !deliveryBoy ||
      !['delivery_boy', 'deliveryman'].includes(deliveryBoy.role)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid delivery partner',
      });
    }

    // Update shipment
    const shipment = await Shipment.findByIdAndUpdate(
      req.params.id,
      {
        assignedTo: deliveryBoyId,
        assignedAt: new Date(),
        status: 'assigned',
      },
      { new: true },
    ).populate('assignedTo', 'name phone');

    if (!shipment) {
      return res.status(404).json({
        success: false,
        message: 'Shipment not found',
      });
    }

    // Create status history
    await ShipmentStatus.create({
      shipmentId: shipment._id,
      status: 'assigned',
      remarks: `Assigned to ${deliveryBoy.name}`,
      updatedBy: req.user.userId,
    });

    res.status(200).json({
      success: true,
      message: 'Delivery partner assigned successfully',
      data: shipment,
    });
  } catch (error) {
    console.error('Assign Delivery Boy Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to assign delivery partner',
      error: error.message,
    });
  }
});

// ============ UPDATE SHIPMENT STATUS ============
router.patch('/shipments/:id/status', async (req, res) => {
  try {
    const { status, remarks } = req.body;

    const validStatuses = [
      'pending',
      'confirmed',
      'assigned',
      'picked_up',
      'in_transit',
      'out_for_delivery',
      'delivered',
      'cancelled',
      'failed',
      'returned',
    ];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status',
      });
    }

    const shipment = await Shipment.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true },
    );

    if (!shipment) {
      return res.status(404).json({
        success: false,
        message: 'Shipment not found',
      });
    }

    // Create status history
    await ShipmentStatus.create({
      shipmentId: shipment._id,
      status,
      remarks: remarks || `Status updated to ${status}`,
      updatedBy: req.user.userId,
    });

    res.status(200).json({
      success: true,
      message: 'Status updated successfully',
      data: shipment,
    });
  } catch (error) {
    console.error('Update Status Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update status',
      error: error.message,
    });
  }
});

// ============ GET DELIVERY PARTNERS ============
router.get('/delivery-partners', async (req, res) => {
  try {
    const { status, page = 1, limit = 20, search } = req.query;
    
    const filter = {
      role: 'delivery_boy', // ✅ Fixed: Use correct role
    };

    if (status !== 'all') {
      filter.isActive = status === 'active';
    }

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
      ];
    }

    const skip = (page - 1) * limit;
    const partners = await User.find(filter)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await User.countDocuments(filter);

    // Calculate stats for each partner
    const partnersWithStats = await Promise.all(
      partners.map(async (partner) => {
        const stats = await Shipment.aggregate([
          { $match: { assignedTo: partner._id } },
          {
            $group: {
              _id: null,
              activeShipments: {
                $sum: {
                  $cond: [
                    {
                      $in: ['$status', ['assigned', 'picked_up', 'in_transit', 'out_for_delivery']]
                    },
                    1,
                    0
                  ]
                }
              },
              completedDeliveries: {
                $sum: {
                  $cond: [{ $eq: ['$status', 'delivered'] }, 1, 0]
                }
              },
              totalAssigned: { $sum: 1 }
            }
          }
        ]);

        return {
          ...partner.toObject(),
          stats: stats[0] || { activeShipments: 0, completedDeliveries: 0, totalAssigned: 0 }
        };
      })
    );

    res.status(200).json({
      success: true,
      data: {
        deliveryPartners: partnersWithStats,
        pagination: {
          total,
          page: parseInt(page),
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error('Get Partners Error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch partners' });
  }
});

// ============ GET SINGLE DELIVERY PARTNER ============
router.get('/delivery-partners/:id', async (req, res) => {
  try {
    const deliveryPartner = await User.findById(req.params.id).select(
      '-password -refreshToken',
    );

    if (
      !deliveryPartner ||
      !['delivery_boy', 'deliveryman'].includes(deliveryPartner.role)
    ) {
      return res.status(404).json({
        success: false,
        message: 'Delivery partner not found',
      });
    }

    // Get stats
    const activeShipments = await Shipment.countDocuments({
      assignedTo: deliveryPartner._id,
      status: {
        $in: ['assigned', 'picked_up', 'in_transit', 'out_for_delivery'],
      },
    });

    const completedDeliveries = await Shipment.countDocuments({
      assignedTo: deliveryPartner._id,
      status: 'delivered',
    });

    const totalAssigned = await Shipment.countDocuments({
      assignedTo: deliveryPartner._id,
    });

    res.status(200).json({
      success: true,
      data: {
        ...deliveryPartner.toObject(),
        stats: {
          activeShipments,
          completedDeliveries,
          totalAssigned,
        },
      },
    });
  } catch (error) {
    console.error('Get Delivery Partner Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch delivery partner',
      error: error.message,
    });
  }
});

// ============ CREATE DELIVERY PARTNER ============
router.post('/delivery-partners/create', async (req, res) => {
  try {
    const { name, email, phone, password, vehicleType, licenseNumber, vehicleNumber } = req.body;

    // Check if user exists
    const existingUser = await User.findOne({
      $or: [{ email }, { phone }]
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User with this email or phone already exists',
      });
    }

    const newPartner = new User({
      name,
      email,
      phone,
      password, // Will be hashed in pre-save middleware
      role: 'delivery_boy',
      isActive: true,
      vehicleType,
      licenseNumber,
      vehicleNumber,
    });

    await newPartner.save();

    res.status(201).json({
      success: true,
      message: 'Delivery partner created successfully',
      data: newPartner,
    });
  } catch (error) {
    console.error('Create Partner Error:', error);
    res.status(500).json({ success: false, message: 'Failed to create partner' });
  }
});


// ============ UPDATE DELIVERY PARTNER ============
router.patch('/delivery-partners/:id', async (req, res) => {
  try {
    const { name, phone, email, vehicleType, licenseNumber, vehicleNumber } =
      req.body;

    const updateData = {};
    if (name) updateData.name = name;
    if (phone) updateData.phone = phone;
    if (email) updateData.email = email;
    if (vehicleType) updateData.vehicleType = vehicleType;
    if (licenseNumber) updateData.licenseNumber = licenseNumber;
    if (vehicleNumber) updateData.vehicleNumber = vehicleNumber;

    const deliveryPartner = await User.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true },
    ).select('-password -refreshToken');

    if (!deliveryPartner) {
      return res.status(404).json({
        success: false,
        message: 'Delivery partner not found',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Delivery partner updated successfully',
      data: deliveryPartner,
    });
  } catch (error) {
    console.error('Update Delivery Partner Error:', error);

    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'Email or phone already exists',
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to update delivery partner',
      error: error.message,
    });
  }
});

// ✅ ============ TOGGLE DELIVERY PARTNER STATUS ============
router.patch('/delivery-partners/:id/toggle-status', async (req, res) => {
  try {
    const partner = await User.findOne({
      _id: req.params.id,
      role: 'delivery_boy',
    });

    if (!partner) {
      return res.status(404).json({
        success: false,
        message: 'Delivery partner not found',
      });
    }

    partner.isActive = !partner.isActive;
    await partner.save();

    res.status(200).json({
      success: true,
      message: partner.isActive
        ? 'Activated successfully'
        : 'Deactivated successfully',
      data: partner,
    });
  } catch (error) {
    console.error('Toggle Error:', error);
    res
      .status(500)
      .json({ success: false, message: 'Failed to update status' });
  }
});

// ✅ ============ DELETE DELIVERY PARTNER ============
router.delete('/delivery-partners/:id', async (req, res) => {
  try {
    const partner = await User.findOne({
      _id: req.params.id,
      role: 'delivery_boy',
    });

    if (!partner) {
      return res
        .status(404)
        .json({ success: false, message: 'Partner not found' });
    }

    await User.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: 'Delivery partner deleted successfully',
    });
  } catch (error) {
    console.error('Delete Error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete' });
  }
});

// ============ GET ALL USERS/CUSTOMERS ============
router.get('/users', async (req, res) => {
  try {
    const { role = 'user', page = 1, limit = 20, search } = req.query;

    const filter = { role };

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
      ];
    }

    const skip = (page - 1) * limit;

    const users = await User.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .select('-password -refreshToken');

    const total = await User.countDocuments(filter);

    res.status(200).json({
      success: true,
      data: {
        users,
        pagination: {
          total,
          page: parseInt(page),
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error('Get Users Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch users',
      error: error.message,
    });
  }
});


module.exports = router;
