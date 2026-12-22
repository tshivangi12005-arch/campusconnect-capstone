// All input is validated here BEFORE it is stored or used in a query.
const CATEGORIES = ['tech', 'learning', 'fun'];
const str = (v) => (typeof v === 'string' ? v.trim() : '');

function isRealDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const isObject = (b) => b && typeof b === 'object' && !Array.isArray(b);

function validateEvent(body) {
  if (!isObject(body)) return { errors: ['Request body must be a JSON object'], value: null };
  const errors = [];
  const title = str(body.title), description = str(body.description), venue = str(body.venue);
  const date = str(body.date), category = str(body.category).toLowerCase();
  if (title.length < 3 || title.length > 80) errors.push('title is required (3-80 characters)');
  if (description.length < 10 || description.length > 300) errors.push('description is required (10-300 characters)');
  if (venue.length < 2 || venue.length > 80) errors.push('venue is required (2-80 characters)');
  if (!isRealDate(date)) errors.push('date is required in YYYY-MM-DD format (e.g. 2027-01-18)');
  if (!CATEGORIES.includes(category)) errors.push('category must be one of: ' + CATEGORIES.join(', '));
  return { errors, value: errors.length ? null : { title, description, venue, date, category } };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateRegister(body) {
  if (!isObject(body)) return { errors: ['Request body must be a JSON object'], value: null };
  const errors = [];
  const name = str(body.name), email = str(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (name.length < 2 || name.length > 60) errors.push('name is required (2-60 characters)');
  if (!EMAIL_RE.test(email) || email.length > 254) errors.push('a valid email is required');
  if (password.length < 8 || password.length > 72) errors.push('password must be 8-72 characters');
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) errors.push('password must contain at least one letter and one number');
  return { errors, value: errors.length ? null : { name, email, password } };
}

function validateLogin(body) {
  if (!isObject(body)) return { errors: ['Request body must be a JSON object'], value: null };
  const email = str(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password || email.length > 254 || password.length > 200) {
    return { errors: ['email and password are required'], value: null };
  }
  return { errors: [], value: { email, password } };
}

module.exports = { validateEvent, validateRegister, validateLogin, CATEGORIES };
