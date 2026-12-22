const express = require('express');
const bcrypt = require('bcryptjs');
const { wrap } = require('../util');
const { validateRegister, validateLogin } = require('../validate');
const { publicUser } = require('../auth');

module.exports = function authRoutes({ store, auth, limiter, bcryptRounds }) {
  const router = express.Router();
  // Compared against when the email does not exist, so response time does not reveal valid emails
  const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-1', bcryptRounds);

  router.post('/register', limiter, wrap(async (req, res) => {
    const { errors, value } = validateRegister(req.body);
    if (errors.length) return res.status(400).json({ error: 'Validation failed', details: errors });
    if (await store.users.findOne({ email: value.email })) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    const passwordHash = await bcrypt.hash(value.password, bcryptRounds);
    // role is ALWAYS "student" here; it is never read from the request (prevents privilege escalation)
    const user = await store.users.create({ name: value.name, email: value.email, passwordHash, role: 'student' });
    auth.issueToken(res, user);
    res.status(201).json({ user: publicUser(user) });
  }));

  router.post('/login', limiter, wrap(async (req, res) => {
    const { errors, value } = validateLogin(req.body);
    if (errors.length) return res.status(400).json({ error: 'Validation failed', details: errors });
    const user = await store.users.findOne({ email: value.email });
    const match = await bcrypt.compare(value.password, user ? user.passwordHash : DUMMY_HASH);
    if (!user || !match) return res.status(401).json({ error: 'Invalid email or password' });
    auth.issueToken(res, user);
    res.json({ user: publicUser(user) });
  }));

  router.post('/logout', (req, res) => {
    auth.clearToken(res);
    res.json({ message: 'Logged out' });
  });

  router.get('/me', auth.requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

  return router;
};
