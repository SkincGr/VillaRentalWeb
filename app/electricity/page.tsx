'use client';

import { useState, useEffect, Fragment } from 'react';
import { Zap, Calculator, RotateCcw, Save, Trash2 } from 'lucide-react';
import { ElectricityInput, BillGroup, computeBill } from '@/lib/electricity';
import { useAuth } from '@/context/AuthContext';

const STORAGE_KEY = 'vr-electricity';

// Supply prices: DEI G1, August 2026, with on-time payment discount.
// Regulated charges: as listed on the same DEI price sheet.
const DEFAULTS: ElectricityInput = {
  kwh: 1000, kwhNight: 0, kwh4m: 0, kwhNight4m: 0, kva: 8, days: 30,
  fixedPerMonth: 5, price: 0.15394, priceNight: 0.12313, discountPct: 0, fluctuationPerKwh: 0,
  systemPerKwh: 0.01151, networkPerKva: 6.766, networkPerKwh: 0.00349, etmear: 0.017,
  yko1: 0.0069, yko2: 0.05, yko3: 0.085, ykoNight2: 0.015, ykoNight3: 0.03,
  efk: 0.0022, specialFeePct: 0.5, vatPct: 6,
  ertPerMonth: 3, sqm: 0, municipalFeePerSqm: 0, municipalTaxPerSqm: 0, zonePrice: 0, ageFactor: 1, tapPerMille: 0.35,
  otherWithVat: 0, otherNoVat: 0,
};

type FieldKey = keyof ElectricityInput;
type Typed = Partial<Record<FieldKey, string>>;
interface Profile {
  name: string;
  settings: { first: Typed; second: Typed };
}

// Left empty, they are estimated from the period; set 2 does not copy them from set 1
const AUTO_FIELDS: FieldKey[] = ['kwh4m', 'kwhNight4m'];

// Fields that accept negative amounts (credits)
const SIGNED_FIELDS: FieldKey[] = ['fluctuationPerKwh', 'otherWithVat', 'otherNoVat'];

// `fill` marks the values that depend on the user's own bill
const SECTIONS: { title: string; fill?: boolean; fields: [FieldKey, string][] }[] = [
  {
    title: 'Κατανάλωση & παροχή',
    fill: true,
    fields: [
      ['kwh', 'Κατανάλωση ημέρας (kWh)'],
      ['kwhNight', 'Κατανάλωση νύχτας (kWh)'],
      ['kwh4m', 'Τετραμήνου ημέρας (kWh, για ΥΚΩ)'],
      ['kwhNight4m', 'Τετραμήνου νύχτας (kWh, για ΥΚΩ)'],
      ['kva', 'Ισχύς παροχής (kVA)'],
      ['days', 'Ημέρες περιόδου'],
    ],
  },
  {
    title: 'Προμήθεια (του παρόχου σου)',
    fill: true,
    fields: [
      ['fixedPerMonth', 'Πάγιο €/μήνα'],
      ['price', 'Τιμή €/kWh'],
      ['priceNight', '€/kWh νυχτερινό'],
      ['discountPct', 'Έκπτωση % (αν δεν είναι στην τιμή)'],
      ['fluctuationPerKwh', 'Ρήτρα διακύμανσης €/kWh'],
    ],
  },
  {
    title: 'Δήμος & ΤΑΠ',
    fill: true,
    fields: [
      ['sqm', 'Εμβαδόν τ.μ.'],
      ['municipalFeePerSqm', 'Δημοτικά τέλη €/τ.μ./έτος'],
      ['municipalTaxPerSqm', 'Δημοτικός φόρος €/τ.μ./έτος'],
      ['zonePrice', 'Τιμή ζώνης €/τ.μ.'],
      ['ageFactor', 'Συντελεστής παλαιότητας'],
      ['tapPerMille', 'Συντελεστής ΤΑΠ ‰'],
    ],
  },
  {
    title: 'Άλλα στον λογαριασμό (πίστωση με −)',
    fill: true,
    fields: [
      ['otherWithVat', 'Άλλα € με ΦΠΑ'],
      ['otherNoVat', 'Άλλα € χωρίς ΦΠΑ'],
    ],
  },
  {
    title: 'Ρυθμιζόμενες χρεώσεις (προσυμπληρωμένες)',
    fields: [
      ['systemPerKwh', 'Μεταφορά €/kWh'],
      ['networkPerKva', 'Διανομή €/kVA/έτος'],
      ['networkPerKwh', 'Διανομή €/kWh'],
      ['yko1', 'ΥΚΩ έως 1600 kWh/4μηνο'],
      ['yko2', 'ΥΚΩ 1601–2000'],
      ['yko3', 'ΥΚΩ πάνω από 2000'],
      ['ykoNight2', 'ΥΚΩ νύχτας 1601–2000'],
      ['ykoNight3', 'ΥΚΩ νύχτας πάνω από 2000'],
      ['etmear', 'ΕΤΜΕΑΡ €/kWh'],
    ],
  },
  {
    title: 'Φόροι & ΕΡΤ (προσυμπληρωμένα)',
    fields: [
      ['efk', 'ΕΦΚ €/kWh'],
      ['specialFeePct', 'Ειδικό Τέλος %'],
      ['vatPct', 'ΦΠΑ %'],
      ['ertPerMonth', 'ΕΡΤ €/μήνα'],
    ],
  },
];

const GROUP_LABELS: Record<BillGroup, string> = {
  supply: 'Χρεώσεις προμήθειας',
  regulated: 'Ρυθμιζόμενες χρεώσεις',
  taxes: 'Φόροι & τέλη',
  other: 'ΕΡΤ, Δήμος & άλλα',
};

function applyTyped(base: ElectricityInput, typed: Typed): ElectricityInput {
  const result = { ...base };
  (Object.keys(typed) as FieldKey[]).forEach(key => {
    const text = typed[key]?.replace(',', '.').trim();
    const value = Number(text);
    if (text && Number.isFinite(value) && (value >= 0 || SIGNED_FIELDS.includes(key))) result[key] = value;
  });
  return result;
}

function money(n: number) {
  return `€${n.toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function ElectricityPage() {
  const { theme } = useAuth();

  const [first, setFirst] = useState<Typed>({});
  const [second, setSecond] = useState<Typed>({ kwh: '2000' });
  const [computed, setComputed] = useState<{ inputs: ElectricityInput[]; signature: string } | null>(null);
  const [restored, setRestored] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved?.first) setFirst(saved.first);
      if (saved?.second) setSecond(saved.second);
      if (saved?.selected) {
        setSelected(saved.selected);
        setName(saved.selected);
      }
    } catch { /* storage unavailable */ }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ first, second, selected }));
    } catch { /* storage unavailable */ }
  }, [first, second, selected, restored]);

  async function loadProfiles() {
    try {
      const res = await fetch(`/api/electricity/profiles?t=${Date.now()}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setProfiles(json.profiles || []);
    } catch (err) {
      console.error('Profiles fetch error:', err);
      setMessage({ error: true, text: 'Δεν φορτώθηκαν οι αποθηκευμένοι λογαριασμοί.' });
    }
  }

  useEffect(() => {
    loadProfiles();
  }, []);

  // Set 2 starts from set 1 and replaces only what was typed in its own column
  const firstInput = applyTyped(DEFAULTS, first);
  const secondInput = applyTyped({ ...firstInput, kwh4m: 0, kwhNight4m: 0 }, second);
  const signature = JSON.stringify([firstInput, secondInput]);
  const bills = computed?.inputs.map(computeBill);

  const chooseProfile = (profileName: string) => {
    setSelected(profileName);
    setName(profileName);
    setMessage(null);
    const profile = profiles.find(p => p.name === profileName);
    if (!profile) return;
    const nextFirst = profile.settings.first || {};
    const nextSecond = profile.settings.second || {};
    setFirst(nextFirst);
    setSecond(nextSecond);
    const a = applyTyped(DEFAULTS, nextFirst);
    const b = applyTyped({ ...a, kwh4m: 0, kwhNight4m: 0 }, nextSecond);
    setComputed({ inputs: [a, b], signature: JSON.stringify([a, b]) });
  };

  async function sendProfile(method: 'POST' | 'DELETE', body: object, done: string, nextSelected: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/electricity/profiles', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      await loadProfiles();
      setSelected(nextSelected);
      setName(nextSelected);
      setMessage({ error: false, text: done });
    } catch (err) {
      console.error('Profile save error:', err);
      setMessage({ error: true, text: 'Η ενέργεια απέτυχε. Δοκίμασε ξανά.' });
    } finally {
      setBusy(false);
    }
  }

  const saveProfile = () => {
    const profileName = name.trim();
    if (!profileName) {
      setMessage({ error: true, text: 'Γράψε πρώτα ένα όνομα.' });
      return;
    }
    if (profileName !== selected && profiles.some(p => p.name === profileName)
      && !window.confirm(`Υπάρχει ήδη το «${profileName}». Να αντικατασταθεί;`)) return;

    // Store the pre-filled values too, so a saved bill does not change if the defaults change
    const filled: Typed = {};
    (Object.keys(DEFAULTS) as FieldKey[]).forEach(key => {
      if (first[key] !== undefined) filled[key] = first[key];
      else if (DEFAULTS[key] !== 0) filled[key] = String(DEFAULTS[key]);
    });
    sendProfile('POST', { name: profileName, settings: { first: filled, second } }, 'Αποθηκεύτηκε.', profileName);
  };

  const deleteProfile = () => {
    if (!selected || !window.confirm(`Να διαγραφεί το «${selected}»;`)) return;
    sendProfile('DELETE', { name: selected }, 'Διαγράφηκε.', '');
  };

  const compute = (e: React.FormEvent) => {
    e.preventDefault();
    setComputed({ inputs: [firstInput, secondInput], signature });
  };

  const isDark = theme === 'dark';
  const panel = isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-300 text-slate-900';
  const muted = isDark ? 'text-slate-400' : 'text-slate-600';
  const line = isDark ? 'border-slate-800' : 'border-slate-200';
  const band = isDark ? 'bg-slate-800/60' : 'bg-slate-100';
  const inputClass = `w-full min-w-0 px-2 py-1 rounded-lg border text-sm font-bold text-right focus:outline-none focus:border-sky-500 ${
    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
  }`;
  const barField = `px-2.5 py-1.5 rounded-xl border text-xs sm:text-sm font-bold focus:outline-none focus:border-sky-500 ${
    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
  }`;
  const cell = 'px-2 py-1.5 text-right whitespace-nowrap';
  const setStart = `${cell} border-l ${line}`;

  return (
    <div className="h-full flex flex-col max-w-7xl mx-auto w-full overflow-hidden space-y-4">
      <div className={`p-3 sm:p-4 rounded-2xl border-2 shadow-md shrink-0 space-y-2 ${panel}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg sm:text-2xl font-bold flex items-center gap-2">
            <Zap className="w-6 h-6 text-amber-400" />
            <span>Ηλεκτρικό Ρεύμα</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <select
              aria-label="Αποθηκευμένοι λογαριασμοί"
              value={selected}
              onChange={(e) => chooseProfile(e.target.value)}
              className={`${barField} cursor-pointer`}
            >
              <option value="">— Επιλογή λογαριασμού —</option>
              {profiles.map(p => (
                <option key={p.name} value={p.name}>{p.name}</option>
              ))}
            </select>
            <input
              aria-label="Όνομα λογαριασμού"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              placeholder="Όνομα"
              className={`${barField} w-40`}
            />
            <button type="button" onClick={saveProfile} disabled={busy} className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white font-bold cursor-pointer">
              <Save className="w-3.5 h-3.5" /> Αποθήκευση
            </button>
            {selected && (
              <button type="button" onClick={deleteProfile} disabled={busy} className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 disabled:opacity-50 font-bold cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" /> Διαγραφή
              </button>
            )}
          </div>
        </div>
        {message && (
          <p role="status" className={`text-xs font-semibold text-right ${message.error ? 'text-rose-500' : 'text-emerald-500'}`}>{message.text}</p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto pb-20 min-h-0">
        <div className="grid grid-cols-1 xl:grid-cols-[22rem_1fr] gap-4 items-start">
          {/* Entry form: two columns of values */}
          <form onSubmit={compute} className={`p-4 rounded-2xl border space-y-3 ${panel}`}>
            <div className="grid grid-cols-[1fr_5.5rem_5.5rem] gap-2 items-center text-xs font-bold text-sky-500 text-right">
              <button type="submit" className="justify-self-start flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-bold cursor-pointer">
                <Calculator className="w-4 h-4" /> Υπολογισμός
              </button>
              <span>Σετ 1</span>
              <span>Σετ 2</span>
            </div>

            {SECTIONS.map(section => (
              <div key={section.title} className="space-y-1.5">
                <p className={`text-[11px] font-bold uppercase tracking-wide pt-2 border-t ${line} ${section.fill ? 'text-amber-500' : muted}`}>{section.title}</p>
                {section.fields.map(([key, label]) => (
                  <div key={key} className="grid grid-cols-[1fr_5.5rem_5.5rem] gap-2 items-center text-xs">
                    <span>{label}</span>
                    <input
                      aria-label={`${label}, σετ 1`}
                      inputMode="decimal"
                      value={first[key] ?? (section.fill && DEFAULTS[key] === 0 ? '' : String(DEFAULTS[key]))}
                      placeholder={AUTO_FIELDS.includes(key) ? 'αυτόματο' : section.fill ? '0' : undefined}
                      onChange={(e) => setFirst(prev => ({ ...prev, [key]: e.target.value }))}
                      className={section.fill ? `${inputClass} !border-amber-500/60` : inputClass}
                    />
                    <input
                      aria-label={`${label}, σετ 2`}
                      inputMode="decimal"
                      value={second[key] ?? ''}
                      placeholder={AUTO_FIELDS.includes(key) ? 'αυτόματο' : String(firstInput[key])}
                      onChange={(e) => setSecond(prev => {
                        const next = { ...prev, [key]: e.target.value };
                        if (e.target.value === '') delete next[key];
                        return next;
                      })}
                      className={inputClass}
                    />
                  </div>
                ))}
              </div>
            ))}

            <p className="text-[11px] text-amber-500 font-semibold">Με πορτοκαλί: όσα συμπληρώνεις από τον λογαριασμό σου.</p>
            <p className={`text-[11px] ${muted}`}>Στο Σετ 2, ό,τι μένει κενό παίρνει την τιμή του Σετ 1. Εξαίρεση το τετράμηνο: κενό σημαίνει kWh περιόδου ανηγμένες σε 120 ημέρες.</p>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => { setFirst({}); setSecond({ kwh: '2000' }); setComputed(null); setSelected(''); setName(''); setMessage(null); }}
                className="flex items-center gap-1 text-xs font-bold text-sky-500 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Επαναφορά
              </button>
            </div>
          </form>

          {/* Result */}
          <div className="space-y-3 min-w-0">
            {!bills ? (
              <div className={`p-12 rounded-2xl border text-center text-sm ${panel} ${muted}`}>
                Συμπλήρωσε τα στοιχεία και πάτησε «Υπολογισμός».
              </div>
            ) : (
              <>
                {computed?.signature !== signature && (
                  <div className="p-2 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-500 text-xs font-bold text-center">
                    Άλλαξες τιμές. Πάτησε ξανά «Υπολογισμός».
                  </div>
                )}
                <div className={`rounded-2xl border overflow-x-auto ${panel}`}>
                  <table className="w-full text-xs sm:text-sm tabular-nums">
                    <thead>
                      <tr className={`border-b ${line}`}>
                        <th className="px-2 py-2 text-left" rowSpan={2}>Χρέωση</th>
                        {bills.map((bill, n) => (
                          <th key={n} colSpan={3} className={`px-2 py-2 text-center text-sky-500 border-l ${line}`}>
                            Σετ {n + 1} · {bill.totalKwh.toLocaleString('el-GR')} kWh
                          </th>
                        ))}
                      </tr>
                      <tr className={`border-b text-[11px] ${line} ${muted}`}>
                        {bills.map((_, n) => (
                          <Fragment key={n}>
                            <th className={setStart}>Ποσό</th>
                            <th className={cell}>ΦΠΑ</th>
                            <th className={cell}>Σύνολο</th>
                          </Fragment>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(Object.keys(GROUP_LABELS) as BillGroup[]).map(group => (
                        <Fragment key={group}>
                          <tr className={band}>
                            <td className="px-2 py-1 font-bold">{GROUP_LABELS[group]}</td>
                            {bills.map((bill, n) => (
                              <td key={n} colSpan={3} className={`${setStart} font-bold`}>
                                {money(bill.lines.filter(l => l.group === group).reduce((s, l) => s + l.total, 0))}
                              </td>
                            ))}
                          </tr>
                          {bills[0].lines.filter(l => l.group === group).map(row => (
                            <tr key={row.key} className={`border-b ${line}`}>
                              <td className="px-2 py-1.5">{row.label}</td>
                              {bills.map((bill, n) => {
                                const item = bill.lines.find(l => l.key === row.key)!;
                                return (
                                  <Fragment key={n}>
                                    <td className={setStart}>
                                      {money(item.amount)}
                                      {row.key === 'yko' && (
                                        <span className={`block text-[10px] ${muted}`}>τετράμηνο {bill.ykoBaseKwh.toLocaleString('el-GR')} kWh</span>
                                      )}
                                    </td>
                                    <td className={`${cell} ${muted}`}>{item.vatPct.toLocaleString('el-GR')}%</td>
                                    <td className={`${cell} font-semibold`}>{money(item.total)}</td>
                                  </Fragment>
                                );
                              })}
                            </tr>
                          ))}
                        </Fragment>
                      ))}
                      <tr className={`border-t-2 font-extrabold ${line}`}>
                        <td className="px-2 py-3">Τελικό ποσό πληρωμής</td>
                        {bills.map((bill, n) => (
                          <Fragment key={n}>
                            <td className={setStart}>{money(bill.amount)}</td>
                            <td className={cell}>{money(bill.vat)}</td>
                            <td className={`${cell} text-base text-emerald-500`}>{money(bill.total)}</td>
                          </Fragment>
                        ))}
                      </tr>
                      <tr className={`font-extrabold ${band}`}>
                        <td className="px-2 py-3">Μέση τιμή ανά kWh</td>
                        {bills.map((bill, n) => (
                          <td key={n} colSpan={3} className={`${setStart} text-base text-amber-500`}>
                            {bill.avgPerKwh === null ? '—' : `€${bill.avgPerKwh.toLocaleString('el-GR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className={`text-[11px] ${muted}`}>
                  Οι προεπιλογές είναι το οικιακό τιμολόγιο Γ1 της ΔΕΗ (Αυγούστου 2026, με έκπτωση εμπρόθεσμης εξόφλησης). Άλλαξέ τες με τις τιμές του λογαριασμού σου.
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
