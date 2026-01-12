const mongoose = require('mongoose');

const ShipmentSchema = new mongoose.Schema({
  trackingCode: {
    type: String,
    unique: true,
    index: true,
  },

  sender: {
    name: {
      type: String,
      required: true,
    },
    phone: {
      type: String,
      required: true,
    },
    email: String,
    address: {
      street: String,
      city: String,
      state: String,
      pincode: {
        type: String,
        required: true,
      },
    },
  },

  receiver: {
    name: {
      type: String,
      required: true,
    },
    phone: {
      type: String,
      required: true,
    },
    email: String,
    address: {
      street: String,
      city: String,
      state: String,
      pincode: {
        type: String,
        required: true,
      },
    },
  },

  package: {
    weight: {
      type: Number,
      required: true,
      min: 0.1,
      max: 100,
    },
    description: String,
    value: Number,
    fragile: {
      type: Boolean,
      default: false,
    },
  },

  deliveryMethod: {
    type: String,
    enum: ['surface', 'express_air', 'cargo_ship'],
    required: true,
  },

  pricing: {
    basePrice: Number,
    weightCharges: Number,
    distanceCharges: Number,
    tax: Number,
    total: {
      type: Number,
      required: true,
    },
  },

  payment: {
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed', 'refunded'],
      default: 'pending',
    },
    method: {
      type: String,
      enum: ['upi', 'card', 'cash', 'wallet'],
    },
    transactionId: String,
    paidAt: Date,
    qrCode: String,
  },

  status: {
    type: String,
    enum: [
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
    ],
    default: 'pending',
  },

  assignedTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  assignedAt: Date,

  estimatedPickup: Date,
  estimatedDelivery: Date,
  actualPickup: Date,
  actualDelivery: Date,

  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },

  notes: String,
  cancellationReason: String,

  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

// ✅ CORRECT WAY - No next() callback needed in newer Mongoose
ShipmentSchema.pre('save', function () {
  if (!this.trackingCode) {
    this.trackingCode = generateTrackingCode();
  }
  this.updatedAt = Date.now();
});

// Helper function to generate tracking code
function generateTrackingCode() {
  const prefix = 'LM';
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  const suffix = 'IN';
  return `${prefix}-${random}-${suffix}`;
}

module.exports = mongoose.model('Shipment', ShipmentSchema);
