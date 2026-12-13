export interface ImportLine {
  row: number;
  kind: 'new' | 'skip' | 'error';
  text: string;
  warning: string | null;
}

export interface ImportResult {
  lines: ImportLine[];
  counts: { created: number; skipped: number; errors: number };
  /** No errors and at least one new reservation */
  canApply: boolean;
  applied: boolean;
  ids: number[];
  newCustomers: number;
}

export function importReservations(
  buffer: Buffer | ArrayBuffer,
  options: {
    apply: boolean;
    /** Houses the importer may write to; null = all (command line script) */
    houseIds: number[] | null;
    query: (text: string, params?: unknown[]) => Promise<any[]>;
    transaction: <T>(work: (run: (text: string, params?: unknown[]) => Promise<any[]>) => Promise<T>) => Promise<T>;
  }
): Promise<ImportResult>;
