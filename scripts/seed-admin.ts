import * as mongoose from 'mongoose';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';

dotenv.config();

const UserSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true },
    role: { type: String, required: true },
    regionIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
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

async function seed() {
  const uri = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/olida-rm';
  await mongoose.connect(uri);
  const email = 'admin@olida.com';
  const existing = await User.findOne({ email });
  if (existing) {
    console.log(`User ${email} already exists. Skipping.`);
    await mongoose.disconnect();
    return;
  }
  const passwordHash = await bcrypt.hash('Admin123!', 12);
  await User.create({ email, passwordHash, role: 'super_admin', firstName: 'Super', lastName: 'Admin' });
  console.log(`Seeded super_admin: ${email} / Admin123!`);
  await mongoose.disconnect();
}

seed().catch((err) => { console.error(err); process.exit(1); });
