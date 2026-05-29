import * as mongoose from 'mongoose';
import * as dotenv from 'dotenv';

dotenv.config();

const LocationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    address: { type: String, default: '' },
    contactPhone: { type: String, default: null },
    contactEmail: { type: String, default: null },
    operatingHours: {
      type: [{ open: { type: String, default: null }, close: { type: String, default: null } }],
      default: () => Array.from({ length: 7 }, () => ({ open: null, close: null })),
    },
    amenities: { type: [String], default: [], enum: ['wifi', 'parking', 'coffee', 'whiteboard'] },
    photoFilenames: { type: [String], default: [] },
    isVisible: { type: Boolean, default: true },
  },
  { timestamps: true },
);

const MembershipTypeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    slug: { type: String, required: true, unique: true, enum: ['virtual', 'standard', 'full_day'] },
    requiresRemoteLockPin: { type: Boolean, required: true, default: false },
  },
  { timestamps: true },
);

const RoomSchema = new mongoose.Schema(
  {
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    type: { type: String, required: true, enum: ['interior', 'window', 'suite', 'group'] },
    hourlyRate: { type: Number, required: true, min: 0 },
    dailyRate: { type: Number, required: true, min: 0 },
    isVisible: { type: Boolean, default: true },
    isFullDayAvailable: { type: Boolean, default: false },
  },
  { timestamps: true },
);
RoomSchema.index({ locationId: 1, name: 1 }, { unique: true });

const Location = mongoose.model('Location', LocationSchema);
const MembershipType = mongoose.model('MembershipType', MembershipTypeSchema);
const Room = mongoose.model('Room', RoomSchema);

const WEEKDAY = { open: '09:00', close: '18:00' };
const SAT = { open: '10:00', close: '14:00' };
const CLOSED = { open: null, close: null };

const LOCATIONS = [
  {
    name: 'Olida HQ',
    address: '100 Market St, Springfield',
    contactPhone: '+1 555-0100',
    contactEmail: 'hq@olida.example',
    operatingHours: [WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, SAT, CLOSED],
    amenities: ['wifi', 'coffee'],
    isVisible: true,
  },
  {
    name: 'Olida Branch 2',
    address: '42 Elm Ave, Springfield',
    contactPhone: '+1 555-0142',
    contactEmail: 'branch2@olida.example',
    operatingHours: [WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, SAT, CLOSED],
    amenities: ['wifi', 'parking'],
    isVisible: true,
  },
];

const TYPES = [
  { name: 'Virtual', slug: 'virtual' as const, requiresRemoteLockPin: false },
  { name: 'Standard', slug: 'standard' as const, requiresRemoteLockPin: true },
  { name: 'Full-day', slug: 'full_day' as const, requiresRemoteLockPin: true },
];

const ROOMS_BY_LOCATION: Record<string, Array<Record<string, unknown>>> = {
  'Olida HQ': [
    { name: 'Studio A', type: 'window', hourlyRate: 40, dailyRate: 280, isFullDayAvailable: false },
    { name: 'Studio B', type: 'interior', hourlyRate: 30, dailyRate: 220, isFullDayAvailable: false },
    { name: 'Group Room', type: 'group', hourlyRate: 50, dailyRate: 400, isFullDayAvailable: true },
  ],
  'Olida Branch 2': [
    { name: 'Studio C', type: 'window', hourlyRate: 35, dailyRate: 250, isFullDayAvailable: false },
    { name: 'Studio D', type: 'interior', hourlyRate: 25, dailyRate: 180, isFullDayAvailable: false },
  ],
};

async function seed() {
  const uri = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/olida-rm';
  await mongoose.connect(uri);

  for (const loc of LOCATIONS) {
    const existing = await Location.findOne({ name: loc.name });
    if (!existing) {
      await Location.create(loc as Record<string, unknown>);
      console.log(`Seeded Location: ${loc.name}`);
    } else {
      // Idempotent backfill: only set fields that are missing/empty.
      const set: Record<string, unknown> = {};
      if (!existing.get('address')) set.address = loc.address;
      if (existing.get('contactPhone') == null) set.contactPhone = loc.contactPhone;
      if (existing.get('contactEmail') == null) set.contactEmail = loc.contactEmail;
      const hours = existing.get('operatingHours') as unknown[] | undefined;
      if (!hours || hours.length !== 7) set.operatingHours = loc.operatingHours;
      const am = existing.get('amenities') as unknown[] | undefined;
      if (!am || am.length === 0) set.amenities = loc.amenities;
      if (existing.get('isVisible') == null) set.isVisible = true;
      if (Object.keys(set).length > 0) {
        await Location.updateOne({ _id: existing._id }, { $set: set });
        console.log(`Backfilled Location: ${loc.name} (${Object.keys(set).join(', ')})`);
      } else {
        console.log(`Location "${loc.name}" already complete. Skipping.`);
      }
    }
  }

  for (const type of TYPES) {
    const existing = await MembershipType.findOne({ slug: type.slug });
    if (existing) console.log(`MembershipType "${type.slug}" already exists. Skipping.`);
    else {
      await MembershipType.create(type);
      console.log(`Seeded MembershipType: ${type.name} (${type.slug})`);
    }
  }

  for (const [locationName, rooms] of Object.entries(ROOMS_BY_LOCATION)) {
    const loc = await Location.findOne({ name: locationName });
    if (!loc) continue;
    for (const room of rooms) {
      const existing = await Room.findOne({ locationId: loc._id, name: room.name as string });
      if (existing) console.log(`Room "${room.name}" @ ${locationName} exists. Skipping.`);
      else {
        await Room.create({ ...room, locationId: loc._id });
        console.log(`Seeded Room: ${room.name} @ ${locationName}`);
      }
    }
  }

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
