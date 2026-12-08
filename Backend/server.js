require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const multer = require('multer');

const { initializeDatabase, isUniqueViolation } = require('./database/database');
const { getSecret } = require('./config/jwt');

getSecret(); // fails fast in production if JWT_SECRET is missing

const app = express();
app.set('trust proxy', 1); // behind Render's proxy

const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow same-origin / curl (no Origin header) and the configured frontends
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
    credentials: true
  })
);
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
app.use(express.json());

app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false }));

// The server starts listening before the database is ready (a paused Azure SQL database can take a
// minute to wake), so API calls get a clear 503 until it is.
let databaseReady = false;
app.setDatabaseReady = (ready) => {
  databaseReady = ready;
};

app.get('/health', (req, res) => res.json({ status: 'OK', database: databaseReady ? 'ready' : 'starting', timestamp: new Date().toISOString() }));

app.use('/api', (req, res, next) => {
  if (!databaseReady) {
    return res.status(503).json({ error: 'The database is starting up. Please try again in a moment.' });
  }
  next();
});

app.get('/', (req, res) => {
  res.json({
    message: 'Re-Mmogo API is running',
    version: '1.0.0',
    endpoints: {
      health: '/health',
      auth: '/api/auth',
      groups: '/api/groups',
      members: '/api/groups/:groupId/members',
      contributions: '/api/groups/:groupId/contributions',
      loans: '/api/groups/:groupId/loans',
      reports: '/api/groups/:groupId/reports'
    }
  });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/groups', require('./routes/groups'));

app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} not found` });
});

// Global error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err instanceof multer.MulterError || /Invalid file type/.test(err.message)) {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 5MB)' : err.message });
  }
  if (/not allowed by CORS/.test(err.message)) return res.status(403).json({ error: err.message });
  if (isUniqueViolation(err)) {
    return res.status(409).json({ error: 'That record already exists or conflicts with existing data' });
  }
  console.error('Server error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  const server = app.listen(PORT, () => console.log(`Re-Mmogo API listening on port ${PORT}`));
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is already in use` : error);
    process.exit(1);
  });

  initializeDatabase()
    .then(() => {
      app.setDatabaseReady(true);
      console.log('Database connected');
    })
    .catch((error) => {
      console.error('Failed to initialize database:', error.message);
      process.exit(1);
    });
}

module.exports = app;
