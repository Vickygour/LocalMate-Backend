// models/ShipmentStatus.js
const mongoose = require('mongoose');

const ShipmentStatusSchema = new mongoose.Schema({
  shipmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Shipment',
    required: true,
    index: true,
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
    required: true,
  },

  // Location when status changed
  location: {
    name: String,
    coordinates: {
      lat: Number,
      lng: Number,
    },
    address: String,
  },

  // Who changed the status
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },

  // Notes/Remarks
  remarks: String,

  // Timestamp
  timestamp: {
    type: Date,
    default: Date.now,
    index: true,
  },

  // Proof (for delivery)
  proof: {
    type: {
      type: String,
      enum: ['signature', 'photo', 'otp'],
    },
    data: String, // Image URL or signature data
  },
});

// Compound index for faster queries
ShipmentStatusSchema.index({ shipmentId: 1, timestamp: -1 });

module.exports = mongoose.model('ShipmentStatus', ShipmentStatusSchema);
