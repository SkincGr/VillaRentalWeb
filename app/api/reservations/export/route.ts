import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { query, errorMessage } from '@/lib/db';
import { allowedHouseIds, requireSession } from '@/lib/access';
import columns from '@/lib/reservationColumns.json';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DATE_FORMAT = 'dd/mm/yyyy';
const HEADER: Record<string, string> = Object.fromEntries(columns.map(c => [c.key, c.header]));

// Calendar date of a timestamp as a UTC-midnight Date, so Excel shows the same day on every machine
function dayOf(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(value as string);
  return isNaN(d.getTime()) ? null : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

const yesNo = (v: unknown) => (v ? 'ΝΑΙ' : 'ΟΧΙ');

/**
 * GET /api/reservations/export[?house=<id>][&template=1]
 * An Excel file with the reservations of the logged-in user's houses (all of them, or one house).
 * The first column is the unique reservation id. The same layout is read by scripts/import-reservations.js;
 * `template=1` gives the layout with one example row and the lists of valid houses and platforms.
 */
export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  try {
    const url = new URL(request.url);
    const template = url.searchParams.get('template') === '1';
    const houseParam = url.searchParams.get('house');
    const allowed = await allowedHouseIds(session);
    const houseIds = houseParam && /^\d+$/.test(houseParam)
      ? allowed.filter(id => id === Number(houseParam))
      : allowed;

    const [rows, houses, platforms] = await Promise.all([
      template ? Promise.resolve([]) : query(
        `select r.reser_id, h.house_name, p.name as platform, c.name as customer, c.email, c.phone,
                r.start_date, r.end_date, r.fee::float8 as fee, r.num_of_visitors, r.kids,
                r.advanced_payment, r.payed, r.canceled, r.rank, r.reservation_day, r.notes, r.comments
           from public.reservations r
           left join public.houses h on h.house_aid = r.f_house_aid
           left join public.platforms p on p.platform_id = r.f_platform_id
           left join public.customers c on c.custom_id = r.f_custom_id
          where r.f_house_aid = any($1::bigint[])
          order by r.start_date asc, r.reser_id`,
        [houseIds]
      ),
      query<{ house_name: string }>('select house_name from public.houses where house_aid = any($1::bigint[]) order by house_aid', [houseIds]),
      query<{ name: string }>('select name from public.platforms order by platform_id'),
    ]);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'VillaRentalWeb';
    const sheet = workbook.addWorksheet('Κρατήσεις', { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = columns.map(c => ({ header: c.header, key: c.key, width: c.width }));

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
    headerRow.alignment = { vertical: 'middle' };

    if (template) {
      sheet.addRow({
        house: houses[0]?.house_name?.trim(), platform: platforms[0]?.name?.trim(), customer: 'Παράδειγμα Πελάτης',
        email: 'example@mail.com', phone: '+30 6900000000', start: new Date(Date.UTC(2027, 5, 5)), end: new Date(Date.UTC(2027, 5, 12)),
        fee: 2500, visitors: 4, kids: 0, advance: 0, payed: 'ΟΧΙ', canceled: 'ΟΧΙ', rank: 9,
        reservationDay: new Date(Date.UTC(2026, 11, 1)), notes: 'Διέγραψε αυτή τη γραμμή πριν το import',
      });
    } else {
      for (const r of rows as any[]) {
        sheet.addRow({
          id: r.reser_id, house: r.house_name?.trim(), platform: r.platform?.trim(), customer: r.customer?.trim(),
          email: r.email, phone: r.phone, start: dayOf(r.start_date), end: dayOf(r.end_date), fee: r.fee,
          visitors: r.num_of_visitors, kids: r.kids, advance: r.advanced_payment, payed: yesNo(r.payed),
          canceled: yesNo(r.canceled), rank: r.rank, reservationDay: dayOf(r.reservation_day),
          notes: r.notes, comments: r.comments,
        });
      }
    }
    for (const key of ['start', 'end', 'reservationDay']) sheet.getColumn(key).numFmt = DATE_FORMAT;
    for (const key of ['fee', 'advance']) sheet.getColumn(key).numFmt = '#,##0.00';
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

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
      ['', ''],
      ['Έγκυρα σπίτια', houses.map(h => h.house_name?.trim()).join(' | ')],
      ['Έγκυρες πλατφόρμες', platforms.map(p => p.name?.trim()).join(' | ')],
    ];
    lines.forEach(([a, b]) => { const row = help.addRow([a, b]); row.getCell(1).font = { bold: true }; row.alignment = { wrapText: true, vertical: 'top' }; });

    const buffer = await workbook.xlsx.writeBuffer();
    const stamp = new Date().toISOString().slice(0, 10);
    const name = template ? 'krathseis-template.xlsx' : `krathseis-export-${stamp}.xlsx`;
    return new NextResponse(buffer as ArrayBuffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Reservations export error:', err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
