// Makes the login account of a manager the system admin (sees and does everything).
// Only an admin can make other admins from Master Data, so the first one is set here.
//
//   node scripts/make-admin.js alex@gmail.com            -> make admin
//   node scripts/make-admin.js alex@gmail.com --remove   -> take the admin flag away
//
// Reads DATABASE_URL from .env.local. Only manager accounts can be admins.
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const email = (process.argv[2] || '').trim().toLowerCase();
const remove = process.argv.includes('--remove');
if (!email) {
  console.error('Usage: node scripts/make-admin.js <email> [--remove]');
  process.exit(1);
}

const env = fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8');
const match = env.match(/^DATABASE_URL=(.*)$/m);
if (!match) {
  console.error('DATABASE_URL not found in .env.local');
  process.exit(1);
}

(async () => {
  const client = new Client({ connectionString: match[1].trim().replace(/^["']|["']$/g, '') });
  await client.connect();
  try {
    await client.query('alter table public.user_accounts add column if not exists is_admin boolean not null default false');
    const found = await client.query(
      'select account_aid, role, is_admin from public.user_accounts where lower(email) = $1',
      [email]
    );
    if (found.rows.length === 0) throw new Error(`No account with email ${email}`);
    if (found.rows[0].role !== 'MANAGER') throw new Error('Only a manager account can be an admin');

    if (remove) {
      const others = await client.query(
        'select 1 from public.user_accounts where is_admin and account_aid <> $1',
        [found.rows[0].account_aid]
      );
      if (others.rows.length === 0) throw new Error('There must be at least one admin left');
    }

    await client.query('update public.user_accounts set is_admin = $2 where account_aid = $1', [
      found.rows[0].account_aid,
      !remove,
    ]);
    console.log(`${email} is ${remove ? 'no longer' : 'now'} an admin`);
  } finally {
    await client.end();
  }
})().catch(err => {
  console.error(err.message);
  process.exit(1);
});
