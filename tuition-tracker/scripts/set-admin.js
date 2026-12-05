#!/usr/bin/env node
/**
 * Grants (or revokes) the `admin` role on a Firebase Auth account.
 *
 *   node set-admin.js you@example.com           -> make admin
 *   node set-admin.js you@example.com --revoke  -> remove the role
 *
 * Why a script and not a button in the app?
 *   Custom claims can only be written with the Admin SDK (service account).
 *   Keeping this out of the web app means nobody can promote themselves,
 *   even if they find a bug in the UI. Run it from your own machine.
 *
 * Reads FIREBASE_SERVICE_ACCOUNT_KEY from the environment or .env.local.
 * After running it, SIGN OUT and sign in again so the new claim is in your token.
 */

const fs = require('fs');
const path = require('path');

function loadEnvLocal() {
  const file = path.join(__dirname, '..', '.env.local');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[m[1]] = v;
  }
}

async function main() {
  loadEnvLocal();
  const args = process.argv.slice(2);
  const revoke = args.includes('--revoke');
  const email = args.find((a) => !a.startsWith('--'));

  if (!email) {
    console.error('Usage: node scripts/set-admin.js <email> [--revoke]');
    process.exit(1);
  }
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    console.error('FIREBASE_SERVICE_ACCOUNT_KEY is not set (.env.local or environment).');
    process.exit(1);
  }

  const { initializeApp, cert } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');
  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY)) });
  const auth = getAuth();

  const user = await auth.getUserByEmail(email.trim().toLowerCase());
  const existing = user.customClaims || {};

  if (existing.role === 'student') {
    console.error('Refusing: this account is tagged as a student. Use a separate admin account.');
    process.exit(1);
  }

  const next = { ...existing };
  if (revoke) delete next.role;
  else next.role = 'admin';

  await auth.setCustomUserClaims(user.uid, next);
  // Invalidate refresh tokens so a revoked admin loses access quickly.
  if (revoke) await auth.revokeRefreshTokens(user.uid);

  console.log(
    revoke
      ? `Removed admin role from ${user.email}.`
      : `${user.email} is now an admin. Sign out and sign in again for it to take effect.`
  );
}

main().catch((e) => {
  console.error('Failed:', e.message || e);
  process.exit(1);
});
