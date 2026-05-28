import * as mongoose from 'mongoose';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';

dotenv.config();

const UserSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true },
    role: { type: String, required: true },
    locationIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    isActive: { type: Boolean, default: true },
    passwordResetToken: { type: String, default: null },
    passwordResetExpiresAt: { type: Date, default: null },
    refreshTokenHash: { type: String, default: null },
  },
  { timestamps: true },
);

const User = mongoose.model('User', UserSchema);

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

async function seed() {
  const uri = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/olida-rm';
  await mongoose.connect(uri);

  const email = required('SEED_ADMIN_EMAIL').toLowerCase();
  const password = required('SEED_ADMIN_PASSWORD');
  const firstName = required('SEED_ADMIN_FIRST_NAME');
  const lastName = required('SEED_ADMIN_LAST_NAME');

  const existing = await User.findOne({ email });
  if (existing) {
    console.log(`User ${email} already exists. Skipping.`);
    await mongoose.disconnect();
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await User.create({ email, passwordHash, role: 'super_admin', firstName, lastName });
  console.log(`Seeded super_admin: ${email}`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
