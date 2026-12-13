// Creates (or resets) a hidden system admin: a manager + login account that no other user
// can see in Master Data (managers list, accounts list); only the account itself sees it.
//
//   HIDDEN_ADMIN_PASSWORD='...' node scripts/create-hidden-admin.js "Display name" login@example.com
//
// The password is read from the environment so it is never stored in a file.
// Reads DATABASE_URL from .env.local.
const fs = require('fs');
const path = require('path');
const { randomBytes, scryptSync } = require('crypto');
const { Client } = require('pg');

const [name, rawEmail] = process.argv.slice(2);
const email = (rawEmail || '').trim().toLowerCase();
const password = process.env.HIDDEN_ADMIN_PASSWORD || '';
if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
  console.error('Usage: HIDDEN_ADMIN_PASSWORD=<8+ chars> node scripts/create-hidden-admin.js "<name>" <email>');
  process.exit(1);
}

const env = fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8');
const url = env.match(/^DATABASE_URL=(.*)$/m);
if (!url) {
  console.error('DATABASE_URL not found in .env.local');
  process.exit(1);
}

// Same format as lib/accounts.ts: scrypt$<salt hex>$<hash hex>
const salt = randomBytes(16);
const hash = `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`;

(async () => {
  const client = new Client({ connectionString: url[1].trim().replace(/^["']|["']$/g, '') });
  await client.connect();
  try {
    await client.query('begin');
    await client.query('alter table public.user_accounts add column if not exists is_admin boolean not null default false');
    await client.query('alter table public.user_accounts add column if not exists is_hidden boolean not null default false');

    const existing = await client.query(
      'select account_aid, f_manager_aid, role from public.user_accounts where lower(email) = $1',
      [email]
    );
    if (existing.rows.length > 0) {
      const acc = existing.rows[0];
      if (acc.role !== 'MANAGER') throw new Error('That email belongs to an owner account');
      await client.query(
        'update public.user_accounts set password_hash = $2, is_admin = true, is_hidden = true where account_aid = $1',
        [acc.account_aid, hash]
      );
      console.log(`Updated the existing account ${email} (manager #${acc.f_manager_aid}): hidden admin, password reset`);
    } else {
      const manager = await client.query('insert into public.managers (name) values ($1) returning manager_aid', [name]);
      await client.query(
        "insert into public.user_accounts (email, password_hash, role, f_manager_aid, is_admin, is_hidden) values ($1, $2, 'MANAGER', $3, true, true)",
        [email, hash, manager.rows[0].manager_aid]
      );
      console.log(`Created hidden admin ${email} (manager #${manager.rows[0].manager_aid})`);
    }
    await client.query('commit');
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
})().catch(err => {
  console.error(err.message);
  process.exit(1);
});
