require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const createApp = require('./src/app');
const createJsonStore = require('./src/store/jsonStore');
const createMongoStore = require('./src/store/mongoStore');

const isProd = process.env.NODE_ENV === 'production';
const PORT = process.env.PORT || 5000;
const dataDir = path.join(__dirname, 'data');
const bcryptRounds = Number(process.env.BCRYPT_ROUNDS) || 10;

async function seedAdmin(store) {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || !password) {
    console.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set: no admin account will be created.');
    return;
  }
  if (password.length < 8) { console.warn('ADMIN_PASSWORD is too short (min 8): admin not created.'); return; }
  if (await store.users.findOne({ email })) return;
  await store.users.create({ name: 'Admin', email, passwordHash: await bcrypt.hash(password, bcryptRounds), role: 'admin' });
  console.log('Admin account created for ' + email);
}

async function start() {
  let jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    if (isProd) { console.error('JWT_SECRET must be set in production.'); process.exit(1); }
    jwtSecret = crypto.randomBytes(32).toString('hex');
    console.warn('JWT_SECRET not set: using a temporary one (everyone is logged out on restart).');
  }
  const uri = (process.env.MONGODB_URI || '').trim();
  if (isProd && !uri) { console.error('MONGODB_URI must be set in production.'); process.exit(1); }

  const store = uri ? createMongoStore(uri, dataDir) : createJsonStore(dataDir);
  await store.init();
  await seedAdmin(store);

  createApp(store, { jwtSecret, secureCookies: isProd, bcryptRounds }).listen(PORT, () => {
    console.log('CampusConnect running at http://localhost:' + PORT);
    console.log('Storage: ' + store.name);
  });
}

start().catch((err) => { console.error('Failed to start:', err.message); process.exit(1); });
