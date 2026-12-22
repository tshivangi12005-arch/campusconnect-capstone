const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { createAuth } = require('./auth');
const authRoutes = require('./routes/auth');
const eventRoutes = require('./routes/events');
const meRoutes = require('./routes/me');

function createApp(store, opts = {}) {
  const { jwtSecret, secureCookies = false, bcryptRounds = 10, authLimitMax = 20, apiLimitMax = 600 } = opts;
  if (!jwtSecret) throw new Error('jwtSecret is required');

  const app = express();
  app.set('trust proxy', 1); // Render sits behind a proxy; needed for correct client IPs and secure cookies

  // Security headers (CSP, no-sniff, frameguard, ...). Google Fonts are allowed for the UI.
  app.use(helmet({ contentSecurityPolicy: { useDefaults: true, directives: { 'upgrade-insecure-requests': null } } }));
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  const limiterMsg = { error: 'Too many requests, please try again later' };
  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: authLimitMax, standardHeaders: true, legacyHeaders: false, message: limiterMsg });
  app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, max: apiLimitMax, standardHeaders: true, legacyHeaders: false, message: limiterMsg }));

  const auth = createAuth({ store, jwtSecret, secureCookies });
  app.use(auth.attachUser);

  app.get('/api/health', (req, res) => res.json({ status: 'ok', store: store.name }));
  app.use('/api/auth', authRoutes({ store, auth, limiter: authLimiter, bcryptRounds }));
  app.use('/api/events', eventRoutes({ store, auth }));
  app.use('/api/me', meRoutes({ store, auth }));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));

  app.use(express.static(path.join(__dirname, '..', '..', 'frontend')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON in request body' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
    if (err.name === 'ValidationError') return res.status(400).json({ error: 'Validation failed', details: Object.values(err.errors).map((e) => e.message) });
    if (err.code === 11000) return res.status(409).json({ error: 'This record already exists' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server' });
  });

  return app;
}

module.exports = createApp;
