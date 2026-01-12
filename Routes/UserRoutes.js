const express = require('express');
const router = express.Router();
const authController = require('../Controllers/UserController');
const {
  authenticate,
  authorize,
  authorizeOwnerOrAdmin,
} = require('../Middleware/Auth');

// Public routes
router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/refresh-token', authController.refreshToken);

// Protected routes
router.post('/logout', authenticate, authController.logout);

// Admin only
router.get('/admin/users', authenticate, authorize('admin'), (req, res) => {
  res.json({ message: 'Admin access granted' });
});

// Deliveryman & Admin
router.get(
  '/deliveries',
  authenticate,
  authorize('deliveryman', 'admin'),
  (req, res) => {
    res.json({ message: 'Delivery access granted' });
  },
);

// Profile access
router.get('/profile/:id', authenticate, authorizeOwnerOrAdmin, (req, res) => {
  res.json({ message: 'Profile access granted' });
});

module.exports = router;
