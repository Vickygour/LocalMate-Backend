// routes/deliveryShipmentRoutes.js
const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../Middleware/Auth');
const Shipment = require('../Models/ShipmentsModel');
const ShipmentStatus = require('../Models/ShipmentStatusModel');
const LiveTracking = require('../Models/LiveTrackingModel');

router.use(authenticate);
router.use(authorize('deliveryman'));

// ============ GET MY ASSIGNED SHIPMENTS ============
router.get('/my-shipments', async (req, res) => {
  try {
    const { status } = req.query;
    const deliveryBoyId = req.user.userId;

    const filter = {
      assignedTo: deliveryBoyId,
    };

    if (status) {
      filter.status = status;
    } else {
      // Default: show active shipments only
      filter.status = {
        $in: ['assigned', 'picked_up', 'in_transit', 'out_for_delivery'],
      };
    }

    const shipments = await Shipment.find(filter).sort({ estimatedPickup: 1 });

    res.status(200).json({
      success: true,
      data: shipments,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch shipments',
      error: error.message,
    });
  }
});

// ============ UPDATE STATUS (Delivery Boy) ============
router.patch('/shipments/:shipmentId/status', async (req, res) => {
  try {
    const { shipmentId } = req.params;
    const { status, remarks, proof, location } = req.body;
    const deliveryBoyId = req.user.userId;

    const shipment = await Shipment.findOne({
      _id: shipmentId,
      assignedTo: deliveryBoyId,
    });

    if (!shipment) {
      return res.status(404).json({
        success: false,
        message: 'Shipment not found or not assigned to you',
      });
    }

    // Update status
    shipment.status = status;

    if (status === 'picked_up') {
      shipment.actualPickup = new Date();
    } else if (status === 'delivered') {
      shipment.actualDelivery = new Date();
    }

    await shipment.save();

    // Create status history
    await ShipmentStatus.create({
      shipmentId: shipment._id,
      status,
      updatedBy: deliveryBoyId,
      remarks,
      location,
      proof,
    });

    res.status(200).json({
      success: true,
      message: 'Status updated successfully',
      data: shipment,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to update status',
      error: error.message,
    });
  }
});

// ============ UPDATE LIVE LOCATION ============
router.post('/update-location', async (req, res) => {
  try {
    const { shipmentId, location, deviceInfo } = req.body;
    const deliveryBoyId = req.user.userId;

    // Verify shipment is assigned to this delivery boy
    const shipment = await Shipment.findOne({
      _id: shipmentId,
      assignedTo: deliveryBoyId,
      status: { $in: ['in_transit', 'out_for_delivery'] },
    });

    if (!shipment) {
      return res.status(404).json({
        success: false,
        message: 'Invalid shipment',
      });
    }

    // Update or create live tracking
    await LiveTracking.findOneAndUpdate(
      { shipmentId },
      {
        deliveryBoyId,
        currentLocation: location,
        deviceInfo,
        lastUpdated: new Date(),
      },
      { upsert: true },
    );

    res.status(200).json({
      success: true,
      message: 'Location updated successfully',
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to update location',
      error: error.message,
    });
  }
});

module.exports = router;
