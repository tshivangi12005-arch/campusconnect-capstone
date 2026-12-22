const express = require('express');
const { wrap } = require('../util');

// Everything here is scoped to the signed-in user (req.user.id from the verified token)
module.exports = function meRoutes({ store, auth }) {
  const router = express.Router();
  router.get('/registrations', auth.requireAuth, wrap(async (req, res) => {
    const [regs, events] = await Promise.all([store.registrations.list({ userId: req.user.id }), store.events.list()]);
    const byId = new Map(events.map((e) => [e.id, e]));
    const result = regs
      .filter((r) => byId.has(r.eventId))
      .map((r) => ({ ...byId.get(r.eventId), registeredAt: r.createdAt }))
      .sort((a, b) => a.date.localeCompare(b.date));
    res.json(result);
  }));
  return router;
};
