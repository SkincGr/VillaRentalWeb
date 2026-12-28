// Which columns the reservation export has, and how a reservation becomes a row of text.
// The Excel file is built on the server (/api/reservations/export); the clipboard copy is built in the
// browser from the reservations the page already has, with the same columns and headers.
import columns from './reservationColumns.json';

export type ExportFields = 'all' | 'short';

// "Ημερομηνίες - Πελάτης - Εθνικότητα": the reservation id and the house, plus these columns only
export const SHORT_KEYS = ['id', 'house', 'start', 'end', 'customer', 'nationality'];

export function exportColumns(fields: ExportFields) {
  return fields === 'short'
    ? SHORT_KEYS.map(key => columns.find(c => c.key === key)!)
    : columns;
}

interface ExportableReservation {
  reser_id: number;
  start_date: string;
  end_date: string;
  fee: number | string;
  num_of_visitors?: number;
  kids?: number;
  advanced_payment?: number;
  estimated_cost?: number | string | null;
  commis_discount?: number | string | null;
  payed?: boolean;
  canceled: boolean;
  rank?: number | string | null;
  reservation_day?: string;
  notes?: string | null;
  comments?: string | null;
  customers?: { name?: string; email?: string | null; phone?: string | null; nationality?: { nationality?: string | null } | null } | null;
  platforms?: { name?: string | null } | null;
  houses?: { house_name?: string | null } | null;
}

const yesNo = (v: unknown) => (v ? 'ΝΑΙ' : 'ΟΧΙ');

// The calendar day of a timestamp, dd/mm/yyyy (the data are stored as dates at UTC midnight)
function day(value: string | undefined): string {
  const m = (value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

// Text a spreadsheet pastes as one cell: no tabs or line breaks inside a value
const cell = (value: unknown) => String(value ?? '').replace(/[\t\r\n]+/g, ' ').trim();

/** The table (headers + rows of text) of the given reservations. `locale` decides the decimal sign of the amounts. */
export function reservationTable(reservations: ExportableReservation[], fields: ExportFields, locale?: string) {
  const cols = exportColumns(fields);
  const number = (v: unknown) => {
    const n = Number(v);
    return v === null || v === undefined || v === '' || !Number.isFinite(n)
      ? ''
      : n.toLocaleString(locale, { useGrouping: false, maximumFractionDigits: 2 });
  };
  const value = (r: ExportableReservation, key: string): string => {
    switch (key) {
      case 'id': return String(r.reser_id);
      case 'house': return cell(r.houses?.house_name);
      case 'platform': return cell(r.platforms?.name);
      case 'customer': return cell(r.customers?.name);
      case 'email': return cell(r.customers?.email);
      case 'phone': return cell(r.customers?.phone);
      case 'nationality': return cell(r.customers?.nationality?.nationality);
      case 'start': return day(r.start_date);
      case 'end': return day(r.end_date);
      case 'fee': return number(r.fee);
      case 'visitors': return number(r.num_of_visitors);
      case 'kids': return number(r.kids);
      case 'advance': return number(r.advanced_payment);
      case 'estimatedCost': return number(r.estimated_cost);
      case 'commisDiscount': return number(r.commis_discount);
      case 'payed': return yesNo(r.payed);
      case 'canceled': return yesNo(r.canceled);
      case 'rank': return number(r.rank);
      case 'reservationDay': return day(r.reservation_day);
      case 'notes': return cell(r.notes);
      case 'comments': return cell(r.comments);
      default: return '';
    }
  };
  return {
    headers: cols.map(c => c.header),
    rows: reservations.map(r => cols.map(c => value(r, c.key))),
  };
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Puts the table on the clipboard as tab separated text (pastes into cells in Excel/Sheets) and as an HTML table. */
export async function copyTable(table: { headers: string[]; rows: string[][] }): Promise<void> {
  const text = [table.headers, ...table.rows].map(row => row.join('\t')).join('\r\n');
  const html =
    '<table><thead><tr>' + table.headers.map(h => `<th>${escapeHtml(h)}</th>`).join('') + '</tr></thead><tbody>' +
    table.rows.map(row => '<tr>' + row.map(c => `<td>${escapeHtml(c)}</td>`).join('') + '</tr>').join('') +
    '</tbody></table>';

  try {
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ]);
      return;
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // fall through to the old way (blocked permission, insecure page)
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('Δεν επιτρέπεται η πρόσβαση στο clipboard από τον browser');
}
