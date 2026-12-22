const express = require('express');
const { wrap } = require('../util');
const { validateEvent, CATEGORIES } = require('../validate');

module.exports = function eventRoutes({ store, auth }) {
  const router = express.Router();
  const notFound = (id) => ({ error: 'Event not found', id });

  // Adds registrationCount (everyone) and registered (only for the signed-in user's own registrations)
  function decorate(events, regs, user) {
    const counts = {};
    regs.forEach((r) => { counts[r.eventId] = (counts[r.eventId] || 0) + 1; });
    const mine = new Set(user ? regs.filter((r) => r.userId === user.id).map((r) => r.eventId) : []);
    return events.map((e) => ({ ...e, registrationCount: counts[e.id] || 0, registered: mine.has(e.id) }));
  }

  // ----- Public reads -----
  router.get('/', wrap(async (req, res) => {
    const { category } = req.query;
    if (category && !CATEGORIES.includes(String(category).toLowerCase())) {
      return res.status(400).json({ error: 'category must be one of: ' + CATEGORIES.join(', ') });
    }
    const filter = category ? { category: String(category).toLowerCase() } : {};
    const [events, regs] = await Promise.all([store.events.list(filter), store.registrations.list()]);
    events.sort((a, b) => a.date.localeCompare(b.date));
    res.json(decorate(events, regs, req.user));
  }));

  router.get('/:id', wrap(async (req, res) => {
    const event = await store.events.get(req.params.id);
    if (!event) return res.status(404).json(notFound(req.params.id));
    res.json(decorate([event], await store.registrations.list({ eventId: event.id }), req.user)[0]);
  }));

  // ----- Admin only: create, update, delete -----
  router.post('/', auth.requireAdmin, wrap(async (req, res) => {
    const { errors, value } = validateEvent(req.body);
    if (errors.length) return res.status(400).json({ error: 'Validation failed', details: errors });
    res.status(201).json(await store.events.create({ ...value, createdBy: req.user.id }));
  }));

  router.put('/:id', auth.requireAdmin, wrap(async (req, res) => {
    const { errors, value } = validateEvent(req.body);
    if (errors.length) return res.status(400).json({ error: 'Validation failed', details: errors });
    const event = await store.events.update(req.params.id, value);
    if (!event) return res.status(404).json(notFound(req.params.id));
    res.json(event);
  }));

  router.delete('/:id', auth.requireAdmin, wrap(async (req, res) => {
    const removed = await store.events.remove(req.params.id);
    if (!removed) return res.status(404).json(notFound(req.params.id));
    await store.registrations.removeWhere({ eventId: removed.id }); // no orphaned registrations
    res.json({ message: 'Event deleted', event: removed });
  }));

  // ----- Signed-in users: register / cancel (always for themselves) -----
  router.post('/:id/register', auth.requireAuth, wrap(async (req, res) => {
    const event = await store.events.get(req.params.id);
    if (!event) return res.status(404).json(notFound(req.params.id));
    if (await store.registrations.findOne({ userId: req.user.id, eventId: event.id })) {
      return res.status(409).json({ error: 'You are already registered for this event' });
    }
    const reg = await store.registrations.create({ userId: req.user.id, eventId: event.id });
    res.status(201).json({ message: 'Registered', registration: reg });
  }));

  router.delete('/:id/register', auth.requireAuth, wrap(async (req, res) => {
    // userId comes from the verified token, never from the request: you can only cancel your own
    const reg = await store.registrations.findOne({ userId: req.user.id, eventId: req.params.id });
    if (!reg) return res.status(404).json({ error: 'You are not registered for this event' });
    await store.registrations.remove(reg.id);
    res.json({ message: 'Registration cancelled' });
  }));

  // ----- Admin only: who registered -----
  router.get('/:id/attendees', auth.requireAdmin, wrap(async (req, res) => {
    const event = await store.events.get(req.params.id);
    if (!event) return res.status(404).json(notFound(req.params.id));
    const [regs, users] = await Promise.all([store.registrations.list({ eventId: event.id }), store.users.list()]);
    const byId = new Map(users.map((u) => [u.id, u]));
    res.json(regs.filter((r) => byId.has(r.userId)).map((r) => ({
      name: byId.get(r.userId).name, email: byId.get(r.userId).email, registeredAt: r.createdAt,
    })));
  }));

  return router;
};
