require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();

// ✅ ALLOW ALL ORIGINS
app.use(cors());
app.use(express.json());

// MongoDB
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log('✅ MongoDB Connected'))
  .catch((err) => {
    console.error('❌ MongoDB Error:', err.message);
    process.exit(1);
  });

// Routes
app.use('/api/auth', require('./Routes/UserRoutes'));
app.use('/api', require('./Routes/PublicRoutes'));
app.use('/api/admin', require('./Routes/adminRoutes'));
app.use('/api/delivery', require('./Routes/delivery'));

app.get('/', (req, res) => {
  res.send('Backend Running 🚀');
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
