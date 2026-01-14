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
      pricing: frontendPricing, // Frontend se pricing
    } = req.body;

    // Validate required fields
    if (!sender || !receiver || !packageDetails || !deliveryMethod) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields',
      });
    }

    // ✅ ALWAYS use frontend pricing if available
    let pricing;
    if (frontendPricing && typeof frontendPricing === 'object') {
      pricing = {
        basePrice: parseFloat(frontendPricing.basePrice) || 50,
        weightCharges: parseFloat(frontendPricing.weightCharges) || 0,
        distanceCharges: parseFloat(frontendPricing.distanceCharges) || 0,
        methodMultiplier: parseFloat(frontendPricing.methodMultiplier) || 1,
        subtotalBeforeMultiplier: parseFloat(frontendPricing.subtotalBeforeMultiplier) || 0,
        subtotalAfterMultiplier: parseFloat(frontendPricing.subtotalAfterMultiplier) || 0,
        tax: parseFloat(frontendPricing.tax) || 0,
        total: parseFloat(frontendPricing.total) || 0,
      };
    } else {
      // Calculate on backend with FIXED logic
      pricing = calculatePricing(
        packageDetails.weight,
        sender.address.pincode,
        receiver.address.pincode,
        deliveryMethod,
      );
    }

    // Generate tracking code
    const trackingCode = generateTrackingCode();

    // Generate QR code
    const qrCode = await generatePaymentQR(pricing.total);

    // Create shipment
    const shipment = await Shipment.create({
      sender,
      receiver,
      package: packageDetails,
      deliveryMethod,
      pricing, // ✅ FIXED pricing save hoga
      payment: {
        status: 'pending',
        qrCode,
      },
      status: 'pending',
      estimatedDelivery: calculateEstimatedDelivery(deliveryMethod),
      trackingCode,
    });

    res.status(201).json({
      success: true,
      message: 'Shipment created successfully',
      data: {
        trackingCode: shipment.trackingCode,
        shipment,
        qrCode,
        pricing, // Return pricing for verification
      },
    });
  } catch (error) {
    console.error('Shipment creation error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create shipment',
      error: error.message,
    });
  }
});

const generateTrackingCode = () => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const prefix = 'LM-';
  const suffix = '-IN';

  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  return prefix + code + suffix;
};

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
  // ✅ Frontend ke hisaab se FIXED rates use karein
  const basePrice = 50;

  // ✅ FIXED: Frontend logic ke hisaab se weight charges
  let weightCharges = 0;
  if (weight <= 10) {
    weightCharges = 30; // First 10kg fixed ₹30
  } else {
    const extraWeight = weight - 10;
    weightCharges = 30 + extraWeight * 5; // ₹5 per extra kg
  }

  // ✅ Distance charges - frontend me nahi dikh rahe, isliye 0
  const distanceCharges = 0;

  // ✅ Method multipliers
  const methodMultiplier =
    {
      surface: 1,
      express_air: 2.5,
      cargo_ship: 1.5,
    }[method] || 1;

  // ✅ CORRECT CALCULATION (Frontend ke hisaab se):
  const subtotalBeforeMultiplier = basePrice + weightCharges;
  const subtotalAfterMultiplier = subtotalBeforeMultiplier * methodMultiplier;
  const tax = subtotalAfterMultiplier * 0.18; // 18% GST
  const total = subtotalAfterMultiplier + tax;

  return {
    basePrice,
    weightCharges: parseFloat(weightCharges.toFixed(2)),
    distanceCharges,
    methodMultiplier,
    subtotalBeforeMultiplier: parseFloat(subtotalBeforeMultiplier.toFixed(2)),
    subtotalAfterMultiplier: parseFloat(subtotalAfterMultiplier.toFixed(2)),
    tax: parseFloat(tax.toFixed(2)),
    total: parseFloat(total.toFixed(2)),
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
