require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// MongoDB Connection
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log('✅ MongoDB Connected'))
  .catch((err) => {
    console.error('❌ MongoDB Error:', err.message);
    process.exit(1);
  });

// ✅ IMPORT ROUTES
const UserRoutes = require('./Routes/UserRoutes');
const PublicRoutes = require('./Routes/PublicRoutes');
const AdminRoutes = require('./Routes/adminRoutes'); // Admin routes
const DeliveryRoutes = require('./Routes/delivery'); // Admin routes

// ✅ REGISTER ROUTES
app.use('/api/auth', UserRoutes); // Auth routes
app.use('/api', PublicRoutes); // Public routes
app.use('/api/admin', AdminRoutes); // Admin routes (protected)
app.use('/api/delivery', DeliveryRoutes); // Admin routes (protected)

// Health check
app.get('/', (req, res) => {
  res.send('Backend Running 🚀');
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Server Error:', err);
  res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || 'Server Error',
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
