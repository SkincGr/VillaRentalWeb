// Imports NEW reservations from an Excel file into the database (command line version of the
// Master Data "Import Κρατήσεων" tab; both use lib/reservationImport.js).
//
//   node scripts/import-reservations.js <file.xlsx>            -> check only, writes nothing
//   node scripts/import-reservations.js <file.xlsx> --apply    -> check, then write (all or nothing)
//
// Layout = the export of the Reservations page (/api/reservations/export?template=1 gives an empty one).
// Reads DATABASE_URL from .env.local.
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { importReservations } = require('../lib/reservationImport');

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const apply = args.includes('--apply');
if (!file) {
  console.error('Usage: node scripts/import-reservations.js <file.xlsx> [--apply]');
  process.exit(1);
}

const env = fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8');
const dbUrl = env.match(/^DATABASE_URL=(.*)$/m);
if (!dbUrl) {
  console.error('DATABASE_URL not found in .env.local');
  process.exit(1);
}

(async () => {
  const client = new Client({ connectionString: dbUrl[1].trim().replace(/^["']|["']$/g, '') });
  await client.connect();
  try {
    const query = async (text, params) => (await client.query(text, params)).rows;
    const transaction = async work => {
      await client.query('begin');
      try {
        const result = await work(query);
        await client.query('commit');
        return result;
      } catch (err) {
        await client.query('rollback').catch(() => undefined);
        throw err;
      }
    };

    const result = await importReservations(fs.readFileSync(file), { apply, houseIds: null, query, transaction });

    const label = { new: 'ΝΕΑ', skip: 'ΠΑΡΑΛΕΙΨΗ', error: 'ΣΦΑΛΜΑ' };
    for (const l of result.lines) {
      console.log(`  γραμμή ${String(l.row).padStart(3)}  ${label[l.kind].padEnd(9)} ${l.text}${l.warning ? `  ⚠ ${l.warning}` : ''}`);
    }
    const { created, skipped, errors } = result.counts;
    console.log(`\nΝέες: ${created} · Παραλείφθηκαν: ${skipped} · Σφάλματα: ${errors}`);
    if (errors > 0) {
      console.log('Δεν γράφτηκε τίποτα: διόρθωσε τα σφάλματα και ξανατρέξε.');
      process.exitCode = 1;
    } else if (!result.canApply) {
      console.log('Δεν υπάρχει τίποτα για import.');
    } else if (!result.applied) {
      console.log('Έλεγχος μόνο (τίποτα δεν γράφτηκε). Για να γραφτούν: πρόσθεσε --apply');
    } else {
      console.log(`Γράφτηκαν ${result.ids.length} κρατήσεις (ID: ${result.ids.join(', ')}), νέοι πελάτες: ${result.newCustomers}.`);
    }
  } finally {
    await client.end();
  }
})().catch(err => {
  console.error(err.message);
  process.exit(1);
});
