// Imports NEW reservations from an Excel file (layout: lib/reservationColumns.json, the same as the export).
// Used by the Master Data "Import Κρατήσεων" tab (/api/reservations/import) and by scripts/import-reservations.js.
//
// Houses and platforms are matched by name (case and accents ignored). A customer is matched by email,
// else by exact name, else created. Rows with an "ID Κράτησης" already exist and are skipped. Nothing is
// written when any row has an error (all or nothing).
const ExcelJS = require('exceljs');
const columns = require('./reservationColumns.json');

const MAX_ROWS = 2000;

const norm = v =>
  String(v ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/ς/g, 'σ').replace(/\s+/g, ' ').trim();

/** Plain value of an ExcelJS cell (text, number, Date, formula result, rich text, hyperlink). */
function cellValue(cell) {
  let v = cell.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in v) v = v.result;
    else if ('richText' in v) v = v.richText.map(t => t.text).join('');
    else if ('text' in v) v = v.text;
  }
  if (typeof v === 'string') v = v.trim();
  return v === '' || v === undefined ? null : v;
}

const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** A calendar date (UTC midnight, like the existing data) from a Date, an Excel serial or dd/mm/yyyy text. */
function parseDate(v) {
  if (v === null) return null;
  if (v instanceof Date) return isNaN(v) ? undefined : new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  if (typeof v === 'number') return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
  const m = String(v).match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  let y, mo, d;
  if (m) [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else {
    const iso = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!iso) return undefined;
    [y, mo, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  }
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date : undefined;
}

function parseNumber(v) {
  if (v === null) return null;
  if (typeof v === 'number') return v;
  let s = String(v).replace(/[€\s]/g, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  const n = Number(s);
  return s !== '' && Number.isFinite(n) ? n : undefined;
}

function parseYesNo(v) {
  if (v === null) return false;
  if (typeof v === 'boolean') return v;
  const s = norm(v);
  if (['ναι', 'yes', 'y', 'true', '1', 'ν'].includes(s)) return true;
  if (['οχι', 'no', 'n', 'false', '0', 'ο'].includes(s)) return false;
  return undefined;
}

/**
 * @param {Buffer|ArrayBuffer} buffer   the .xlsx file
 * @param {{
 *   apply: boolean,
 *   houseIds: number[] | null,                       houses the importer may write to (null = all)
 *   query: (text: string, params?: unknown[]) => Promise<any[]>,
 *   transaction: <T>(work: (run: (text: string, params?: unknown[]) => Promise<any[]>) => Promise<T>) => Promise<T>
 * }} options
 */
async function importReservations(buffer, { apply, houseIds, query, transaction }) {
  // the column is created on first use (same statement as lib/schema.ts)
  await query('alter table public.reservations add column if not exists estimated_cost numeric(12,2) not null default 0, add column if not exists commis_discount numeric(12,2) not null default 0');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet('Κρατήσεις') || workbook.worksheets[0];
  if (!sheet) throw new Error('Το αρχείο δεν έχει φύλλο εργασίας');
  if (sheet.rowCount > MAX_ROWS + 1) throw new Error(`Πολλές γραμμές (το πολύ ${MAX_ROWS})`);

  // Header row -> column keys
  const byHeader = new Map(columns.map(c => [norm(c.header), c.key]));
  const colOf = {};
  sheet.getRow(1).eachCell((cell, index) => {
    const key = byHeader.get(norm(cellValue(cell)));
    if (key) colOf[key] = index;
  });
  const missing = ['house', 'platform', 'customer', 'start', 'end', 'fee'].filter(k => !colOf[k]);
  if (missing.length) {
    throw new Error('Λείπουν στήλες: ' + missing.map(k => columns.find(c => c.key === k).header).join(', '));
  }
  const get = (row, key) => (colOf[key] ? cellValue(row.getCell(colOf[key])) : null);

  const scoped = Array.isArray(houseIds);
  const housesRows = scoped
    ? await query('select house_aid, house_name from public.houses where house_aid = any($1::bigint[])', [houseIds])
    : await query('select house_aid, house_name from public.houses');
  const houses = new Map(housesRows.map(h => [norm(h.house_name), Number(h.house_aid)]));
  const platforms = new Map((await query('select platform_id, name from public.platforms')).map(p => [norm(p.name), Number(p.platform_id)]));
  // A customer is in scope when somebody reserved for them in one of the houses, or when they have no reservation yet
  const customerRows = scoped
    ? await query(
        `select c.custom_id, c.name, c.email from public.customers c
          where exists (select 1 from public.reservations r where r.f_custom_id = c.custom_id and r.f_house_aid = any($1::bigint[]))
             or not exists (select 1 from public.reservations r where r.f_custom_id = c.custom_id)`,
        [houseIds]
      )
    : await query('select custom_id, name, email from public.customers');
  const byEmail = new Map(customerRows.filter(c => c.email).map(c => [norm(c.email), Number(c.custom_id)]));
  const byName = new Map();
  for (const c of customerRows) {
    const key = norm(c.name);
    byName.set(key, byName.has(key) ? null : Number(c.custom_id)); // null = ambiguous name
  }
  const existing = scoped
    ? await query('select reser_id, f_house_aid, f_custom_id, start_date, end_date, canceled from public.reservations where f_house_aid = any($1::bigint[])', [houseIds])
    : await query('select reser_id, f_house_aid, f_custom_id, start_date, end_date, canceled from public.reservations');

  const plan = [];
  const lines = [];
  const seen = new Set();
  const counts = { created: 0, skipped: 0, errors: 0 };
  const add = (row, kind, text, warning = null) => lines.push({ row, kind, text, warning });

  sheet.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const idCell = get(row, 'id');
    const house = get(row, 'house');
    const customerName = get(row, 'customer');
    if (idCell === null && house === null && customerName === null && get(row, 'fee') === null) return; // blank line

    if (idCell !== null) {
      counts.skipped++;
      return add(n, 'skip', `έχει ID ${idCell} (υπάρχει ήδη)`);
    }

    const problems = [];
    const houseId = house === null ? undefined : houses.get(norm(house));
    if (houseId === undefined) problems.push(`άγνωστο σπίτι «${house ?? ''}»`);
    const platformName = get(row, 'platform');
    const platformId = platformName === null ? undefined : platforms.get(norm(platformName));
    if (platformId === undefined) problems.push(`άγνωστη πλατφόρμα «${platformName ?? ''}»`);
    if (customerName === null) problems.push('λείπει ο πελάτης');

    const start = parseDate(get(row, 'start'));
    const end = parseDate(get(row, 'end'));
    if (!start) problems.push('μη έγκυρη ημερομηνία άφιξης');
    if (!end) problems.push('μη έγκυρη ημερομηνία αναχώρησης');
    if (start && end && end <= start) problems.push('η αναχώρηση πρέπει να είναι μετά την άφιξη');

    const fee = parseNumber(get(row, 'fee'));
    if (fee === null || fee === undefined || fee < 0) problems.push('μη έγκυρο ποσό');
    const visitors = get(row, 'visitors') === null ? 1 : parseNumber(get(row, 'visitors'));
    const kids = get(row, 'kids') === null ? 0 : parseNumber(get(row, 'kids'));
    const advance = get(row, 'advance') === null ? 0 : parseNumber(get(row, 'advance'));
    if (!Number.isInteger(visitors) || visitors < 0) problems.push('μη έγκυρα άτομα');
    if (!Number.isInteger(kids) || kids < 0) problems.push('μη έγκυρα παιδιά');
    if (advance === undefined || advance < 0) problems.push('μη έγκυρη προκαταβολή');
    const estimatedCost = get(row, 'estimatedCost') === null ? 0 : parseNumber(get(row, 'estimatedCost'));
    if (estimatedCost === undefined || estimatedCost < 0) problems.push('μη έγκυρο εκτιμώμενο κόστος');
    const commisDiscount = get(row, 'commisDiscount') === null ? 0 : parseNumber(get(row, 'commisDiscount'));
    if (commisDiscount === undefined || commisDiscount < 0) problems.push('μη έγκυρο CommisDiscount');
    const rank = parseNumber(get(row, 'rank'));
    if (rank === undefined || (rank !== null && rank < 0)) problems.push('μη έγκυρη αξιολόγηση');
    const payed = parseYesNo(get(row, 'payed'));
    const canceled = parseYesNo(get(row, 'canceled'));
    if (payed === undefined) problems.push('«Πληρωμένη»: ΝΑΙ ή ΟΧΙ');
    if (canceled === undefined) problems.push('«Ακυρωμένη»: ΝΑΙ ή ΟΧΙ');
    const reservationDay = get(row, 'reservationDay') === null ? null : parseDate(get(row, 'reservationDay'));
    if (reservationDay === undefined) problems.push('μη έγκυρη ημερομηνία κράτησης');

    // Customer: email, else exact name, else a new one
    const email = get(row, 'email') === null ? null : String(get(row, 'email'));
    let customerId = null;
    if (customerName !== null) {
      if (email && byEmail.has(norm(email))) customerId = byEmail.get(norm(email));
      else if (!email && byName.get(norm(customerName)) === null) problems.push(`υπάρχουν πολλοί πελάτες «${customerName}» - βάλε email`);
      else if (!email && byName.has(norm(customerName))) customerId = byName.get(norm(customerName));
    }

    if (problems.length) {
      counts.errors++;
      return add(n, 'error', problems.join('; '));
    }

    // Same house + dates + customer already exists (or twice in the file)
    const dupKey = `${houseId}|${ymd(start)}|${ymd(end)}|${customerId ?? 'new:' + norm(customerName)}`;
    const duplicate = customerId !== null && existing.find(r =>
      Number(r.f_house_aid) === houseId && Number(r.f_custom_id) === customerId &&
      ymd(r.start_date) === ymd(start) && ymd(r.end_date) === ymd(end));
    if (duplicate || seen.has(dupKey)) {
      counts.skipped++;
      return add(n, 'skip', duplicate ? `υπάρχει ήδη ως #${duplicate.reser_id}` : 'διπλή γραμμή στο αρχείο');
    }
    seen.add(dupKey);

    const overlap = !canceled && existing.find(r =>
      !r.canceled && Number(r.f_house_aid) === houseId && r.start_date < end && r.end_date > start);
    plan.push({
      houseId, platformId, customerId, customerName: String(customerName), email,
      phone: get(row, 'phone') === null ? null : String(get(row, 'phone')),
      start, end, fee, visitors, kids, advance, estimatedCost, commisDiscount, rank, payed, canceled, reservationDay,
      notes: get(row, 'notes') === null ? null : String(get(row, 'notes')),
      comments: get(row, 'comments') === null ? null : String(get(row, 'comments')),
    });
    counts.created++;
    add(
      n, 'new',
      `${String(house).trim()} · ${customerName}${customerId === null ? ' (νέος πελάτης)' : ''} · ${ymd(start)} → ${ymd(end)} · €${fee}` +
        (rank !== null ? ` · αξιολόγηση ${rank}` : ''),
      overlap ? `επικάλυψη με την κράτηση #${overlap.reser_id}` : null
    );
  });

  const result = { lines, counts, canApply: counts.errors === 0 && plan.length > 0, applied: false, ids: [], newCustomers: 0 };
  if (!apply || !result.canApply) return result;

  await transaction(async run => {
    const created = new Map(); // customers created by this import (same email or name only once)
    for (const r of plan) {
      let customerId = r.customerId;
      if (customerId === null) {
        const key = r.email ? 'e:' + norm(r.email) : 'n:' + norm(r.customerName);
        if (!created.has(key)) {
          const c = await run('insert into public.customers (name, email, phone) values ($1, $2, $3) returning custom_id', [r.customerName, r.email, r.phone]);
          created.set(key, Number(c[0].custom_id));
        }
        customerId = created.get(key);
      }
      const res = await run(
        `insert into public.reservations
           (f_house_aid, f_platform_id, f_custom_id, start_date, end_date, fee, num_of_visitors, kids,
            advanced_payment, estimated_cost, commis_discount, payed, canceled, rank, reservation_day, notes, comments)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, coalesce($15, now()), $16,$17) returning reser_id`,
        [r.houseId, r.platformId, customerId, r.start, r.end, r.fee, r.visitors, r.kids, r.advance, r.estimatedCost, r.commisDiscount, r.payed,
         r.canceled, r.rank, r.reservationDay, r.notes, r.comments]
      );
      result.ids.push(res[0].reser_id);
    }
    result.newCustomers = created.size;
  });
  result.applied = true;
  return result;
}

module.exports = { importReservations };
