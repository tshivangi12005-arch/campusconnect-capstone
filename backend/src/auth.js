const jwt = require('jsonwebtoken');
const { wrap } = require('./util');

const COOKIE = 'cc_token';
const MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days

// Never send the password hash to the client
function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt };
}

function createAuth({ store, jwtSecret, secureCookies }) {
  // httpOnly: JavaScript cannot read the token (protects against XSS theft)
  // sameSite=lax: browser will not send it on cross-site POST/PUT/DELETE (protects against CSRF)
  const cookieOpts = { httpOnly: true, sameSite: 'lax', secure: !!secureCookies, path: '/' };

  function issueToken(res, user) {
    const token = jwt.sign({ sub: user.id, role: user.role }, jwtSecret, { expiresIn: '7d', algorithm: 'HS256' });
    res.cookie(COOKIE, token, { ...cookieOpts, maxAge: MAX_AGE });
  }
  function clearToken(res) {
    res.clearCookie(COOKIE, cookieOpts);
  }

  // Runs on every request: loads the signed-in user (fresh from the database) into req.user
  const attachUser = wrap(async (req, res, next) => {
    req.user = null;
    const token = req.cookies && req.cookies[COOKIE];
    if (!token) return next();
    let payload;
    try {
      payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    } catch (e) {
      return next(); // expired or tampered token = not signed in
    }
    req.user = (await store.users.get(String(payload.sub))) || null;
    next();
  });

  function requireAuth(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Please log in to continue' });
    next();
  }
  function requireAdmin(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Please log in to continue' });
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    next();
  }

  return { attachUser, requireAuth, requireAdmin, issueToken, clearToken };
}

module.exports = { createAuth, publicUser };
