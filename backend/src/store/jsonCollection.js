// A tiny file-backed collection (used locally and in tests). Same interface as the MongoDB one.
const fs = require('fs');
const { randomUUID } = require('crypto');

const matches = (row, filter) => Object.entries(filter).every(([k, v]) => row[k] === v);

function jsonCollection(file) {
  const load = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []);
  const save = (rows) => {
    fs.writeFileSync(file + '.tmp', JSON.stringify(rows, null, 2));
    fs.renameSync(file + '.tmp', file);
  };
  return {
    async list(filter = {}) { return load().filter((r) => matches(r, filter)); },
    async get(id) { return load().find((r) => r.id === id) || null; },
    async findOne(filter) { return load().find((r) => matches(r, filter)) || null; },
    async create(data) {
      const rows = load();
      const now = new Date().toISOString();
      const row = { id: randomUUID(), ...data, createdAt: now, updatedAt: now };
      rows.push(row); save(rows); return row;
    },
    async update(id, data) {
      const rows = load();
      const i = rows.findIndex((r) => r.id === id);
      if (i === -1) return null;
      rows[i] = { ...rows[i], ...data, id, updatedAt: new Date().toISOString() };
      save(rows); return rows[i];
    },
    async remove(id) {
      const rows = load();
      const i = rows.findIndex((r) => r.id === id);
      if (i === -1) return null;
      const [removed] = rows.splice(i, 1);
      save(rows); return removed;
    },
    async removeWhere(filter) {
      const rows = load();
      const keep = rows.filter((r) => !matches(r, filter));
      save(keep); return rows.length - keep.length;
    },
  };
}

module.exports = jsonCollection;
