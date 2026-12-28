import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { query, errorMessage } from '@/lib/db';
import { ensureReservationEstimatedCostColumn } from '@/lib/schema';
import { allowedHouseIds, requireSession } from '@/lib/access';
import { SessionPayload } from '@/lib/session';
import columns from '@/lib/reservationColumns.json';
import { SHORT_KEYS, ExportFields } from '@/lib/reservationExport';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DATE_FORMAT = 'dd/mm/yyyy';
const HEADER: Record<string, string> = Object.fromEntries(columns.map(c => [c.key, c.header]));
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Calendar date of a timestamp as a UTC-midnight Date, so Excel shows the same day on every machine
function dayOf(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(value as string);
  return isNaN(d.getTime()) ? null : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

const yesNo = (v: unknown) => (v ? 'ΝΑΙ' : 'ΟΧΙ');

interface ExportOptions {
  template: boolean;
  fields: ExportFields;
  house: number | null;      // only this house
  ids: number[] | null;      // only these reservations (what is on the screen)
}

/**
 * The workbook with the reservations of the logged-in user's houses. The first column is the unique
 * reservation id. With fields "all" the layout is the one scripts/import-reservations.js and the
 * import popup read; "short" is a plain report (dates, customer, nationality) that cannot be imported.
 * `template` gives the import layout with one example row and the lists of valid houses and platforms.
 */
async function buildExport(session: SessionPayload, { template, fields, house, ids }: ExportOptions) {
  const allowed = await allowedHouseIds(session);
  const houseIds = house !== null ? allowed.filter(id => id === house) : allowed;
  const full = template || fields === 'all';
  await ensureReservationEstimatedCostColumn();

  const [rows, houses, platforms] = await Promise.all([
    template ? Promise.resolve([]) : query(
      `select r.reser_id, h.house_name, p.name as platform, c.name as customer, c.email, c.phone, n.nationality,
              r.start_date, r.end_date, r.fee::float8 as fee, r.num_of_visitors, r.kids,
              r.advanced_payment, r.estimated_cost::float8 as estimated_cost, r.commis_discount::float8 as commis_discount, r.payed, r.canceled, r.rank, r.reservation_day, r.notes, r.comments
         from public.reservations r
         left join public.houses h on h.house_aid = r.f_house_aid
         left join public.platforms p on p.platform_id = r.f_platform_id
         left join public.customers c on c.custom_id = r.f_custom_id
         left join public.nationality n on n.nationality_aid = c.f_nationallity_aid
        where r.f_house_aid = any($1::bigint[])
          and ($2::int[] is null or r.reser_id = any($2::int[]))
        order by r.start_date asc, r.reser_id`,
      [houseIds, ids]
    ),
    full
      ? query<{ house_name: string }>('select house_name from public.houses where house_aid = any($1::bigint[]) order by house_aid', [houseIds])
      : Promise.resolve([] as { house_name: string }[]),
    full ? query<{ name: string }>('select name from public.platforms order by platform_id') : Promise.resolve([] as { name: string }[]),
  ]);

  // The import layout has no export-only columns (nationality); the short report has just its own
  const cols = fields === 'short' && !template
    ? SHORT_KEYS.map(key => columns.find(c => c.key === key)!)
    : columns.filter(c => !(template && 'exportOnly' in c && c.exportOnly));
  const has = (key: string) => cols.some(c => c.key === key);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'VillaRentalWeb';
  const sheet = workbook.addWorksheet('Κρατήσεις', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = cols.map(c => ({ header: c.header, key: c.key, width: c.width }));

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  headerRow.alignment = { vertical: 'middle' };

  if (template) {
    sheet.addRow({
      house: houses[0]?.house_name?.trim(), platform: platforms[0]?.name?.trim(), customer: 'Παράδειγμα Πελάτης',
      email: 'example@mail.com', phone: '+30 6900000000', start: new Date(Date.UTC(2027, 5, 5)), end: new Date(Date.UTC(2027, 5, 12)),
      fee: 2500, visitors: 4, kids: 0, advance: 0, estimatedCost: 600, commisDiscount: 0, payed: 'ΟΧΙ', canceled: 'ΟΧΙ', rank: 9,
      reservationDay: new Date(Date.UTC(2026, 11, 1)), notes: 'Διέγραψε αυτή τη γραμμή πριν το import',
    });
  } else {
    for (const r of rows as any[]) {
      sheet.addRow({
        id: r.reser_id, house: r.house_name?.trim(), platform: r.platform?.trim(), customer: r.customer?.trim(),
        email: r.email, phone: r.phone, nationality: r.nationality?.trim(), start: dayOf(r.start_date), end: dayOf(r.end_date),
        fee: r.fee, visitors: r.num_of_visitors, kids: r.kids, advance: r.advanced_payment, estimatedCost: r.estimated_cost, commisDiscount: r.commis_discount, payed: yesNo(r.payed),
        canceled: yesNo(r.canceled), rank: r.rank, reservationDay: dayOf(r.reservation_day),
        notes: r.notes, comments: r.comments,
      });
    }
  }
  for (const key of ['start', 'end', 'reservationDay']) if (has(key)) sheet.getColumn(key).numFmt = DATE_FORMAT;
  for (const key of ['fee', 'advance', 'estimatedCost', 'commisDiscount']) if (has(key)) sheet.getColumn(key).numFmt = '#,##0.00';
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };

  if (full) {
    // Drop-down lists for house, platform and yes/no: the valid values live on a hidden sheet
    const lists = workbook.addWorksheet('Λίστες', { state: 'hidden' });
    lists.addRow(['Σπίτια', 'Πλατφόρμες', 'ΝΑΙ/ΟΧΙ']);
    const houseNames = houses.map(h => h.house_name?.trim()).filter(Boolean);
    const platformNames = platforms.map(p => p.name?.trim()).filter(Boolean);
    const rowCount = Math.max(houseNames.length, platformNames.length, 2);
    for (let i = 0; i < rowCount; i++) lists.addRow([houseNames[i] ?? null, platformNames[i] ?? null, ['ΝΑΙ', 'ΟΧΙ'][i] ?? null]);
    const dropdowns: [string, string, number][] = [
      ['house', 'A', houseNames.length],
      ['platform', 'B', platformNames.length],
      ['payed', 'C', 2],
      ['canceled', 'C', 2],
    ];
    const LAST_ROW = 1000;
    for (const [key, listColumn, size] of dropdowns) {
      if (size === 0) continue;
      const column = sheet.getColumn(key).letter;
      for (let r = 2; r <= LAST_ROW; r++) {
        sheet.getCell(`${column}${r}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [`'Λίστες'!$${listColumn}$2:$${listColumn}$${size + 1}`],
          showErrorMessage: true,
          errorStyle: 'stop',
          errorTitle: 'Μη έγκυρη τιμή',
          error: 'Διάλεξε μία τιμή από τη λίστα.',
        };
      }
    }

    // Instructions + the valid names, so the file can double as the import template
    const help = workbook.addWorksheet('Οδηγίες');
    help.getColumn(1).width = 28;
    help.getColumn(2).width = 90;
    const lines: [string, string][] = [
      ['Import', 'Μόνο νέες κρατήσεις: άφησε κενό το «' + HEADER.id + '». Γραμμές με ID υπάρχουν ήδη και παραλείπονται.'],
      ['Υποχρεωτικά', [HEADER.house, HEADER.platform, HEADER.customer, HEADER.start, HEADER.end, HEADER.fee].join(', ')],
      ['Προαιρετικά', [HEADER.email, HEADER.phone, HEADER.visitors + ' (1)', HEADER.kids + ' (0)', HEADER.advance + ' (0)', HEADER.payed + ' (ΟΧΙ)', HEADER.canceled + ' (ΟΧΙ)', HEADER.rank, HEADER.reservationDay + ' (σήμερα)', HEADER.notes, HEADER.comments].join(', ')],
      ['Ημερομηνίες', 'Ημερομηνία Excel ή κείμενο ηη/μμ/εεεε. Η αναχώρηση είναι μετά την άφιξη.'],
      ['ΝΑΙ / ΟΧΙ', 'Για «' + HEADER.payed + '» και «' + HEADER.canceled + '»: ΝΑΙ ή ΟΧΙ.'],
      [HEADER.rank, 'Αξιολόγηση του επισκέπτη (αριθμός, π.χ. 8 ή 9.5). Κενό = χωρίς αξιολόγηση.'],
      ['Πελάτης', 'Αν υπάρχει ήδη (ίδιο email, αλλιώς ίδιο όνομα) χρησιμοποιείται, αλλιώς δημιουργείται νέος.'],
      [HEADER.nationality, 'Μόνο στο export: το import τη διαβάζει αλλά δεν τη χρησιμοποιεί.'],
      ['', ''],
      ['Έγκυρα σπίτια', houses.map(h => h.house_name?.trim()).join(' | ')],
      ['Έγκυρες πλατφόρμες', platforms.map(p => p.name?.trim()).join(' | ')],
    ];
    lines.forEach(([a, b]) => { const row = help.addRow([a, b]); row.getCell(1).font = { bold: true }; row.alignment = { wrapText: true, vertical: 'top' }; });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const stamp = new Date().toISOString().slice(0, 10);
  const name = template
    ? 'krathseis-template.xlsx'
    : `krathseis-export${fields === 'short' ? '-short' : ''}-${stamp}.xlsx`;
  return new NextResponse(buffer as ArrayBuffer, {
    headers: {
      'Content-Type': XLSX_TYPE,
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
    },
  });
}

const fail = (err: unknown) => {
  console.error('Reservations export error:', err);
  return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
};

/** GET /api/reservations/export[?house=<id>][&fields=short][&template=1] */
export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const url = new URL(request.url);
    const houseParam = url.searchParams.get('house');
    return await buildExport(session, {
      template: url.searchParams.get('template') === '1',
      fields: url.searchParams.get('fields') === 'short' ? 'short' : 'all',
      house: houseParam && /^\d+$/.test(houseParam) ? Number(houseParam) : null,
      ids: null,
    });
  } catch (err) {
    return fail(err);
  }
}

/**
 * POST { fields: 'all' | 'short', ids?: number[] } - the Export popup of the Reservations page.
 * Without ids: the whole file (every reservation of the user's houses); with ids: only those, i.e.
 * what the screen shows. Reservations of houses the user has no access to are never included.
 */
export async function POST(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const body = await request.json().catch(() => ({}));
    const ids = Array.isArray(body?.ids)
      ? Array.from(new Set((body.ids as unknown[]).map(Number).filter(n => Number.isInteger(n) && n > 0)))
      : null;
    if (ids && ids.length > 20000) return NextResponse.json({ error: 'Too many reservations' }, { status: 400 });
    return await buildExport(session, {
      template: false,
      fields: body?.fields === 'short' ? 'short' : 'all',
      house: null,
      ids,
    });
  } catch (err) {
    return fail(err);
  }
}
