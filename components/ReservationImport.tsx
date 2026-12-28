'use client';

import { useRef, useState } from 'react';
import { AlertCircle, Check, Download, FileSpreadsheet, RefreshCw, Upload } from 'lucide-react';
import type { ImportResult } from '@/lib/reservationImport';

const REQUIRED = ['Σπίτι', 'Πλατφόρμα', 'Πελάτης', 'Άφιξη', 'Αναχώρηση', 'Ποσό'];
const OPTIONAL = [
  'Email', 'Τηλέφωνο', 'Άτομα', 'Παιδιά', 'Προκαταβολή', 'Εκτιμώμενο Κόστος', 'CommisDiscount', 'Πληρωμένη (ΝΑΙ/ΟΧΙ)', 'Ακυρωμένη (ΝΑΙ/ΟΧΙ)',
  'Αξιολόγηση', 'Ημ. Κράτησης', 'Σημειώσεις', 'Σχόλια',
];

const KIND_STYLE = {
  new: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400',
  skip: 'bg-slate-500/10 border-slate-500/30 text-slate-400',
  error: 'bg-red-500/10 border-red-500/30 text-red-400',
} as const;
const KIND_LABEL = { new: 'Νέα', skip: 'Παράλειψη', error: 'Σφάλμα' } as const;

/**
 * Import of new reservations from an Excel file: check the file first (nothing is written),
 * then confirm. Same layout as the export of the Reservations page.
 */
export default function ReservationImport({
  isDark, canImport, hint, onImported
}: {
  isDark: boolean;
  canImport: boolean;
  hint: string;
  /** Called after reservations were written, so the page behind can reload its list */
  onImported?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = (next: File | null) => {
    setFile(next);
    setResult(null);
    setError('');
  };

  async function send(apply: boolean) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      if (apply) body.append('apply', '1');
      const res = await fetch('/api/reservations/import', { method: 'POST', body, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || `Request failed (${res.status})`);
      setResult(json as ImportResult);
      if (apply && (json as ImportResult).applied) {
        // The file is done: choosing it again must not be possible by accident
        setFile(null);
        if (inputRef.current) inputRef.current.value = '';
        onImported?.();
      }
    } catch (err: any) {
      setResult(null);
      setError(err.message || 'Αποτυχία import');
    } finally {
      setBusy(false);
    }
  }

  const panel = isDark ? 'border-slate-800 bg-slate-950/70' : 'border-slate-200 bg-slate-50';
  const chip = (text: string, required: boolean) => (
    <span
      key={text}
      className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${
        required ? 'bg-sky-500/10 border-sky-500/30 text-sky-400' : 'bg-slate-500/10 border-slate-500/30 text-slate-400'
      }`}
    >
      {text}
    </span>
  );

  return (
    <div className="p-5 space-y-4 text-xs">
      <div className={`p-4 rounded-xl border space-y-3 ${panel}`}>
        <div className="flex items-center gap-2 font-bold text-sky-400 text-sm">
          <FileSpreadsheet className="w-4 h-4" />
          <span>Import νέων κρατήσεων από Excel</span>
        </div>
        <ol className="list-decimal pl-5 space-y-1 text-slate-400">
          <li>Κατέβασε το πρότυπο (ή το «Export Excel» της σελίδας Κρατήσεις) και συμπλήρωσε μία γραμμή ανά κράτηση.</li>
          <li>Άφησε το «ID Κράτησης» <b>κενό</b>. Γραμμές με ID υπάρχουν ήδη και παραλείπονται.</li>
          <li>Πάτα «Έλεγχος αρχείου». Δεν γράφεται τίποτα μέχρι να επιβεβαιώσεις.</li>
          <li>Αν δεν υπάρχουν σφάλματα, πάτα «Εισαγωγή». Αν υπάρχει έστω ένα σφάλμα, δεν γράφεται καμία γραμμή.</li>
        </ol>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-400 w-24">Υποχρεωτικά:</span>
            {REQUIRED.map(t => chip(t, true))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-400 w-24">Προαιρετικά:</span>
            {OPTIONAL.map(t => chip(t, false))}
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Σπίτι και πλατφόρμα γράφονται με το όνομά τους (δεν μετράνε κεφαλαία/τόνοι). Πελάτης: αν υπάρχει ήδη (ίδιο email, αλλιώς ίδιο όνομα) χρησιμοποιείται, αλλιώς δημιουργείται.
          Η αξιολόγηση είναι αριθμός (π.χ. 9 ή 9.5).
        </p>
      </div>

      <div className={`p-4 rounded-xl border space-y-3 ${panel}`}>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/reservations/export?template=1"
            download
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Λήψη πρότυπου Excel</span>
          </a>

          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={!canImport || busy}
            onChange={(e) => reset(e.target.files?.[0] ?? null)}
            title={canImport ? undefined : hint}
            className="text-xs text-slate-400 file:mr-2 file:px-3 file:py-1.5 file:rounded-xl file:border file:border-sky-500/30 file:bg-sky-500/10 file:text-sky-400 file:font-bold file:cursor-pointer disabled:opacity-40"
          />

          <button
            type="button"
            onClick={() => send(false)}
            disabled={!canImport || !file || busy}
            title={canImport ? undefined : hint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy && !result ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            <span>Έλεγχος αρχείου</span>
          </button>

          <button
            type="button"
            onClick={() => send(true)}
            disabled={!canImport || !file || busy || !result?.canApply || result.applied}
            title={canImport ? undefined : hint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy && result ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>Εισαγωγή{result?.canApply && !result.applied ? ` ${result.counts.created} κρατήσεων` : ''}</span>
          </button>
        </div>
        {!canImport && <p className="text-slate-500">{hint}</p>}
        {file && <p className="text-slate-500">Αρχείο: {file.name}</p>}
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result?.applied && (
        <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>
            Γράφτηκαν {result.ids.length} κρατήσεις (ID: {result.ids.join(', ')})
            {result.newCustomers > 0 ? ` και ${result.newCustomers} νέοι πελάτες` : ''}.
          </span>
        </div>
      )}

      {result && (
        <div className={`rounded-xl border overflow-hidden ${panel}`}>
          <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 border-b border-slate-800/60 font-bold">
            <span className="text-emerald-400">Νέες: {result.counts.created}</span>
            <span className="text-slate-400">Παραλείφθηκαν: {result.counts.skipped}</span>
            <span className={result.counts.errors > 0 ? 'text-red-400' : 'text-slate-400'}>Σφάλματα: {result.counts.errors}</span>
            {result.counts.errors > 0 && (
              <span className="text-red-400 font-semibold">Διόρθωσε τα σφάλματα στο αρχείο και έλεγξέ το ξανά: δεν γράφεται τίποτα όσο υπάρχουν.</span>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-800/40">
            {result.lines.length === 0 && <p className="p-4 text-slate-500">Το αρχείο δεν έχει γραμμές κρατήσεων.</p>}
            {result.lines.map(line => (
              <div key={line.row} className="flex items-start gap-3 px-4 py-2">
                <span className="font-mono text-slate-500 w-14 shrink-0">Γρ. {line.row}</span>
                <span className={`px-2 py-0.5 rounded-lg border font-bold shrink-0 ${KIND_STYLE[line.kind]}`}>{KIND_LABEL[line.kind]}</span>
                <span className={isDark ? 'text-slate-200' : 'text-slate-800'}>
                  {line.text}
                  {line.warning && (
                    <span className="ml-2 inline-flex items-center gap-1 text-amber-400 font-semibold">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {line.warning}
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
