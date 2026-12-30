import crypto from 'node:crypto';
import { connectDb, disconnectDb } from '../config/db.js';
import { ManagerInvite } from '../models/ManagerInvite.js';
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
  const email = String(args.email || '').trim().toLowerCase();
  const hours = Number(args.hours || 48);

  if (!isValidEmail(email)) {
    console.error('Usage: npm --prefix backend run create-invite -- --email <approved-email>');
    process.exit(1);
  }

  await connectDb();
  try {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + hours * 3600 * 1000);

    await ManagerInvite.deleteMany({ email, usedAt: null });
    await ManagerInvite.create({ email, tokenHash, expiresAt });

    console.log(`Approved Manager invite created for ${email} (expires ${expiresAt.toISOString()}):`);
    console.log(`Invite Token: ${rawToken}`);
  } finally {
    await disconnectDb();
  }
}

run().catch(err => {
  console.error('Failed to create Manager invite:', err.message);
  process.exit(1);
});
