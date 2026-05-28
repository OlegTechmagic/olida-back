import * as mongoose from 'mongoose';
import * as dotenv from 'dotenv';

dotenv.config();

const LocationSchema = new mongoose.Schema(
  { name: { type: String, required: true, unique: true }, address: { type: String, default: '' } },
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

const Location = mongoose.model('Location', LocationSchema);
const MembershipType = mongoose.model('MembershipType', MembershipTypeSchema);

const LOCATIONS = [
  { name: 'Olida HQ', address: '' },
  { name: 'Olida Branch 2', address: '' },
];

const TYPES = [
  { name: 'Virtual', slug: 'virtual' as const, requiresRemoteLockPin: false },
  { name: 'Standard', slug: 'standard' as const, requiresRemoteLockPin: true },
  { name: 'Full-day', slug: 'full_day' as const, requiresRemoteLockPin: true },
];

async function seed() {
  const uri = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/olida-rm';
  await mongoose.connect(uri);

  for (const loc of LOCATIONS) {
    const existing = await Location.findOne({ name: loc.name });
    if (existing) {
      console.log(`Location "${loc.name}" already exists. Skipping.`);
    } else {
      await Location.create(loc);
      console.log(`Seeded Location: ${loc.name}`);
    }
  }

  for (const type of TYPES) {
    const existing = await MembershipType.findOne({ slug: type.slug });
    if (existing) {
      console.log(`MembershipType "${type.slug}" already exists. Skipping.`);
    } else {
      await MembershipType.create(type);
      console.log(`Seeded MembershipType: ${type.name} (${type.slug})`);
    }
  }

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
