const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/,
        'Please enter a valid email',
      ],
    },
    phone: {
      type: String,
      trim: true,
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false, // Don't return password by default
    },
    role: {
      type: String,
      enum: ['user', 'admin', 'delivery_boy', 'deliveryman'],
      default: 'user',
    },
    refreshToken: {
      type: String,
      select: false, // Don't return refresh token by default
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    // ✅ Vehicle fields for delivery partners (NOT REQUIRED)
    vehicleType: {
      type: String,
      enum: ['bike', 'van', 'truck', 'car', 'scooter'],
      trim: true,
    },
    licenseNumber: {
      type: String,
      trim: true,
      uppercase: true,
    },
    vehicleNumber: {
      type: String,
      trim: true,
      uppercase: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true, // Automatically add createdAt and updatedAt
  },
);

// ✅ Hash password before saving (NO next parameter in newer Mongoose)
UserSchema.pre('save', async function () {
  // Only hash if password is modified
  if (!this.isModified('password')) return;

  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
  } catch (error) {
    throw new Error('Password hashing failed');
  }
});

// ✅ Compare password method
UserSchema.methods.comparePassword = async function (candidatePassword) {
  try {
    return await bcrypt.compare(candidatePassword, this.password);
  } catch (error) {
    throw new Error('Password comparison failed');
  }
};

// ✅ Remove sensitive data when sending user object
UserSchema.methods.toJSON = function () {
  const userObject = this.toObject();
  delete userObject.password;
  delete userObject.refreshToken;
  delete userObject.__v;
  return userObject;
};

module.exports = mongoose.model('User', UserSchema);
