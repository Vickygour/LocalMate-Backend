// routes/delivery.js - NEW FILE
const express = require('express');
const router = express.Router();
const Shipment = require('../Models/ShipmentsModel');
const { authenticate, authorize } = require('../Middleware/Auth');

router.use(authenticate);
router.use(authorize('delivery_boy'));

// ✅ DELIVERY BOY ORDERS
router.get('/orders', async (req, res) => {
  try {
    const orders = await Shipment.find({
      assignedTo: req.user.userId,
      status: {
        $in: ['assigned', 'picked_up', 'in_transit', 'out_for_delivery'],
      },
    })
      .populate('sender', 'name phone address')
      .populate('receiver', 'name phone address')
      .sort({ createdAt: -1 })
      .limit(20);

    // Calculate stats
    const stats = {
      active: await Shipment.countDocuments({
        assignedTo: req.user.userId,
        status: {
          $in: ['assigned', 'picked_up', 'in_transit', 'out_for_delivery'],
        },
      }),
      completed: await Shipment.countDocuments({
        assignedTo: req.user.userId,
        status: 'delivered',
      }),
      earnings: 0, // Calculate from payments
      avgTime: '32',
    };

    res.json({
      success: true,
      data: orders,
      stats,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ✅ UPDATE ORDER STATUS
router.patch('/orders/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['picked_up', 'out_for_delivery', 'delivered'];

    if (!validStatuses.includes(status)) {
      return res
        .status(400)
        .json({ success: false, message: 'Invalid status' });
    }

    const shipment = await Shipment.findOneAndUpdate(
      { _id: req.params.id, assignedTo: req.user.userId },
      { status },
      { new: true },
    ).populate('sender receiver');

    if (!shipment) {
      return res
        .status(404)
        .json({ success: false, message: 'Order not found' });
    }

    res.json({ success: true, message: 'Status updated', data: shipment });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
