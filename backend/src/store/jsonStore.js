const fs = require('fs');
const path = require('path');
const jsonCollection = require('./jsonCollection');

function createJsonStore(dataDir) {
  const events = jsonCollection(path.join(dataDir, 'events.json'));
  const users = jsonCollection(path.join(dataDir, 'users.json'));
  const registrations = jsonCollection(path.join(dataDir, 'registrations.json'));
  return {
    name: 'JSON file store (local development only)',
    events, users, registrations,
    async init() {
      fs.mkdirSync(dataDir, { recursive: true });
      const seed = path.join(dataDir, 'events.seed.json');
      if (!fs.existsSync(path.join(dataDir, 'events.json')) && fs.existsSync(seed)) {
        for (const e of JSON.parse(fs.readFileSync(seed, 'utf8'))) await events.create(e);
      }
    },
    async close() {},
  };
}
module.exports = createJsonStore;
