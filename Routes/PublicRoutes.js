// routes/publicRoutes.js
const express = require('express');
const router = express.Router();
const Shipment = require('../Models/ShipmentsModel');
const ShipmentStatus = require('../Models/ShipmentStatusModel');
const LiveTracking = require('../Models/LiveTrackingModel');

// ============ TRACK SHIPMENT BY CODE ============
router.get('/track/:trackingCode', async (req, res) => {
  try {
    const { trackingCode } = req.params;

    // Find shipment
    const shipment = await Shipment.findOne({ trackingCode })
      .populate('assignedTo', 'name phone')
      .select('-createdBy -payment.transactionId');

    if (!shipment) {
      return res.status(404).json({
        success: false,
        message: 'Invalid tracking code',
      });
    }

    // Get status history
    const statusHistory = await ShipmentStatus.find({
      shipmentId: shipment._id,
    })
      .sort({ timestamp: -1 })
      .populate('updatedBy', 'name');

    // Get live location (if in transit)
    let liveLocation = null;
    if (
      ['in_transit', 'out_for_delivery'].includes(shipment.status) &&
      shipment.assignedTo
    ) {
      liveLocation = await LiveTracking.findOne({
        shipmentId: shipment._id,
      });
    }

    res.status(200).json({
      success: true,
      data: {
        shipment,
        statusHistory,
        liveLocation,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch tracking info',
      error: error.message,
    });
  }
});

// ============ CREATE NEW SHIPMENT (User) ============
router.post('/shipment/create', async (req, res) => {
  try {
    const {
      sender,
      receiver,
      package: packageDetails,
      deliveryMethod,
    } = req.body;

    // Calculate pricing based on weight, distance, method
    const pricing = calculatePricing(
      packageDetails.weight,
      sender.address.pincode,
      receiver.address.pincode,
      deliveryMethod,
    );

    // Generate QR code for payment
    const qrCode = await generatePaymentQR(pricing.total);

    // Create shipment
    const shipment = await Shipment.create({
      sender,
      receiver,
      package: packageDetails,
      deliveryMethod,
      pricing,
      payment: {
        status: 'pending',
        qrCode,
      },
      status: 'pending',
      estimatedDelivery: calculateEstimatedDelivery(deliveryMethod),
    });

    res.status(201).json({
      success: true,
      message: 'Shipment created successfully',
      data: {
        trackingCode: shipment.trackingCode,
        shipment,
        qrCode,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to create shipment',
      error: error.message,
    });
  }
});

// ============ VERIFY PAYMENT ============
router.post('/shipment/:trackingCode/verify-payment', async (req, res) => {
  try {
    const { trackingCode } = req.params;
    const { transactionId, paymentMethod } = req.body;

    const shipment = await Shipment.findOne({ trackingCode });

    if (!shipment) {
      return res.status(404).json({
        success: false,
        message: 'Shipment not found',
      });
    }

    // Verify payment with payment gateway
    const isVerified = await verifyPaymentTransaction(transactionId);

    if (!isVerified) {
      return res.status(400).json({
        success: false,
        message: 'Payment verification failed',
      });
    }

    // Update payment status
    shipment.payment.status = 'completed';
    shipment.payment.method = paymentMethod;
    shipment.payment.transactionId = transactionId;
    shipment.payment.paidAt = new Date();
    shipment.status = 'confirmed';
    await shipment.save();

    // Create status history
    await ShipmentStatus.create({
      shipmentId: shipment._id,
      status: 'confirmed',
      remarks: 'Payment completed successfully',
    });

    res.status(200).json({
      success: true,
      message: 'Payment verified successfully',
      data: {
        trackingCode: shipment.trackingCode,
        status: shipment.status,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Payment verification failed',
      error: error.message,
    });
  }
});

module.exports = router;

// Helper Functions
function calculatePricing(weight, originPin, destPin, method) {
  const basePrice = 50;
  const weightCharge = weight * 20;
  const distance = calculateDistance(originPin, destPin);
  const distanceCharge = distance * 2;

  const methodMultiplier = {
    surface: 1,
    express_air: 2.5,
    cargo_ship: 1.5,
  };

  const subtotal =
    (basePrice + weightCharge + distanceCharge) * methodMultiplier[method];
  const tax = subtotal * 0.18; // 18% GST

  return {
    basePrice,
    weightCharges: weightCharge,
    distanceCharges: distanceCharge,
    tax,
    total: subtotal + tax,
  };
}

function calculateDistance(pin1, pin2) {
  // Implement pincode to distance calculation
  // For demo, returning random distance
  return Math.floor(Math.random() * 500) + 50;
}

function calculateEstimatedDelivery(method) {
  const days = {
    surface: 7,
    express_air: 2,
    cargo_ship: 14,
  };

  const deliveryDate = new Date();
  deliveryDate.setDate(deliveryDate.getDate() + days[method]);
  return deliveryDate;
}

async function generatePaymentQR(amount) {
  // Integrate with UPI payment gateway
  // Return QR code image URL
  return `https://api.qr-code.com/generate?upi=merchant@upi&amount=${amount}`;
}

async function verifyPaymentTransaction(transactionId) {
  // Verify with payment gateway API
  // Return true/false
  return true; // Demo
}
