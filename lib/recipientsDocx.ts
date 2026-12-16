import { Document, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';

/** One recipient of a mail merge */
export interface RecipientRow {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  nationality: string;
  house: string;
  network: string;
  year: string;
}

// The names of the merge fields: Word shows them in "Insert Merge Field"
export const RECIPIENT_COLUMNS: { header: string; value: (r: RecipientRow) => string }[] = [
  { header: 'Όνομα', value: r => r.firstName },
  { header: 'Επίθετο', value: r => r.lastName },
  { header: 'ΠλήρεςΌνομα', value: r => r.fullName },
  { header: 'Email', value: r => r.email },
  { header: 'Εθνικότητα', value: r => r.nationality },
  { header: 'Σπίτι', value: r => r.house },
  { header: 'Δίκτυο', value: r => r.network },
  { header: 'Έτος', value: r => r.year },
];

const cell = (text: string, bold = false) =>
  new TableCell({ children: [new Paragraph({ children: [new TextRun({ text, bold })] })] });

/**
 * A Word document that holds only a table (first row = field names). Word accepts such a file as the
 * data source of a mail merge (Mailings > Select Recipients > Use an Existing List).
 */
export function buildRecipientsDocument(rows: RecipientRow[]): Document {
  const header = new TableRow({ tableHeader: true, children: RECIPIENT_COLUMNS.map(c => cell(c.header, true)) });
  const body = rows.map(r => new TableRow({ children: RECIPIENT_COLUMNS.map(c => cell(c.value(r))) }));
  return new Document({
    sections: [{ children: [new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [header, ...body] })] }],
  });
}
