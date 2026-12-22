// Real database store: MongoDB through Mongoose.
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { CATEGORIES } = require('../validate');

const toJSON = {
  versionKey: false,
  transform: (_doc, ret) => { ret.id = ret._id.toString(); delete ret._id; return ret; },
};

const User = mongoose.models.User || mongoose.model('User', new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['student', 'admin'], default: 'student' },
}, { timestamps: true, toJSON }));

const Event = mongoose.models.Event || mongoose.model('Event', new mongoose.Schema({
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 80 },
  description: { type: String, required: true, trim: true, minlength: 10, maxlength: 300 },
  venue: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  category: { type: String, required: true, enum: CATEGORIES, lowercase: true },
  createdBy: { type: String },
}, { timestamps: true, toJSON }));

const regSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  eventId: { type: String, required: true, index: true },
}, { timestamps: true, toJSON });
regSchema.index({ userId: 1, eventId: 1 }, { unique: true }); // a student can register once per event
const Registration = mongoose.models.Registration || mongoose.model('Registration', regSchema);

function mongoCollection(Model) {
  const clean = (doc) => (doc ? doc.toJSON() : null);
  const ok = (id) => mongoose.isValidObjectId(id); // a malformed id behaves like a missing record
  return {
    async list(filter = {}) { return (await Model.find(filter)).map(clean); },
    async get(id) { return ok(id) ? clean(await Model.findById(id)) : null; },
    async findOne(filter) { return clean(await Model.findOne(filter)); },
    async create(data) { return clean(await Model.create(data)); },
    async update(id, data) { return ok(id) ? clean(await Model.findByIdAndUpdate(id, data, { new: true, runValidators: true })) : null; },
    async remove(id) { return ok(id) ? clean(await Model.findByIdAndDelete(id)) : null; },
    async removeWhere(filter) { return (await Model.deleteMany(filter)).deletedCount; },
  };
}

function createMongoStore(uri, dataDir) {
  const events = mongoCollection(Event);
  return {
    name: 'MongoDB (Mongoose)',
    events, users: mongoCollection(User), registrations: mongoCollection(Registration),
    async init() {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
      await Promise.all([User.init(), Registration.init()]); // make sure unique indexes exist
      if ((await Event.countDocuments()) === 0) {
        const seed = path.join(dataDir, 'events.seed.json');
        if (fs.existsSync(seed)) await Event.insertMany(JSON.parse(fs.readFileSync(seed, 'utf8')));
      }
    },
    async close() { await mongoose.disconnect(); },
  };
}
module.exports = createMongoStore;
