import bcrypt from 'bcryptjs';
import { connectDb, disconnectDb } from '../config/db.js';
import { User } from '../models/User.js';
import { isValidEmail } from '../utils/validation.js';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      out[key] = val;
    }
  }
  return out;
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  const email = String(args.email || process.env.MANAGER_EMAIL || '').trim().toLowerCase();
  const name = String(args.name || process.env.MANAGER_NAME || '').trim();
  const password = String(args.password || process.env.MANAGER_PASSWORD || '');

  if (!isValidEmail(email)) {
    console.error('Usage: npm --prefix backend run create-manager -- --email <email> --name "<name>" --password "<password>"');
    process.exit(1);
  }

  await connectDb();
  try {
    let user = await User.findOne({ email }).select('+passwordHash');
    if (user) {
      user.role = 'manager';
      if (name.length >= 2) user.name = name;
      if (password.length >= 8) {
        user.passwordHash = await bcrypt.hash(password, 10);
        user.authProvider = 'local';
      }
      await user.save();
      console.log(`Promoted/updated Manager account: ${user.email} (${user._id})`);
    } else {
      if (name.length < 2 || password.length < 8) {
        console.error('New Manager account requires --name (min 2 chars) and --password (min 8 chars).');
        process.exit(1);
      }
      const passwordHash = await bcrypt.hash(password, 10);
      user = await User.create({
        name,
        email,
        passwordHash,
        authProvider: 'local',
        role: 'manager'
      });
      console.log(`Created Manager account: ${user.email} (${user._id})`);
    }
  } finally {
    await disconnectDb();
  }
}

run().catch(err => {
  console.error('Failed to create Manager:', err.message);
  process.exit(1);
});
