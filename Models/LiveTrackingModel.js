// models/LiveTracking.js
const mongoose = require('mongoose');

const LiveTrackingSchema = new mongoose.Schema({
  shipmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Shipment',
    required: true,
    unique: true,
  },

  deliveryBoyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },

  // Current live location
  currentLocation: {
    lat: {
      type: Number,
      required: true,
    },
    lng: {
      type: Number,
      required: true,
    },
    accuracy: Number,
    heading: Number, // Direction of movement
    speed: Number, // km/h
  },

  // Last updated
  lastUpdated: {
    type: Date,
    default: Date.now,
  },

  // Battery & Network status (for delivery boy app)
  deviceInfo: {
    battery: Number,
    network: String,
  },
});

// TTL index - automatically delete after 24 hours of last update
LiveTrackingSchema.index({ lastUpdated: 1 }, { expireAfterSeconds: 86400 });

module.exports = mongoose.model('LiveTracking', LiveTrackingSchema);
