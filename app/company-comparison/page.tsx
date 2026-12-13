'use client';

export const dynamic = 'force-dynamic';

import { useState, useEffect, useMemo } from 'react';
import { Scale, RotateCcw } from 'lucide-react';
import { Reservation, Platform, TaxKlimaka, TaxKlimakaItem, HouseOwnerRow, getTaxDiscountPercentage } from '@/lib/models';
import { ComparisonInput, compareScenarios, atRevenue, findBreakEven } from '@/lib/companyComparison';
import { useAuth } from '@/context/AuthContext';
import HouseSelect from '@/components/HouseSelect';

const STORAGE_KEY = 'vr-company-comparison';
const SAMPLE_REVENUES = [10000, 20000, 30000, 40000, 50000, 60000, 80000, 100000];

type FieldKey = keyof ComparisonInput;

const DEFAULTS: ComparisonInput = {
  revenue: 30000, days: 60, platformPct: 3, managerPct: 20, envFeePerDay: 15,
  utilities: 0, cleaning: 0, maintenance: 0, insurance: 0, otherRunning: 0,
  efkaMonthly: 260, accountant: 1800, chamber: 200, businessLevy: 800, bank: 120, software: 200, otherCompany: 0,
  setupCost: 600, setupYears: 5, depreciation: 0, ownerRent: 0,
  vatPct: 13, inputVatPct: 24, managerVatPct: 24, platformVatPct: 0, municipalPct: 0.5, corporatePct: 22, dividendPct: 5,
};

const SECTIONS: { title: string; fields: { key: FieldKey; label: string; hint?: string }[] }[] = [
  {
    title: 'Έσοδα & προμήθειες',
    fields: [
      { key: 'revenue', label: 'Ετήσια έσοδα (€)', hint: 'Ό,τι πληρώνει ο πελάτης' },
      { key: 'days', label: 'Ημέρες ενοικίασης' },
      { key: 'platformPct', label: 'Προμήθεια πλατφόρμας %' },
      { key: 'managerPct', label: 'Προμήθεια διαχείρισης %' },
      { key: 'envFeePerDay', label: 'Περιβαλλοντικό τέλος / ημέρα (€)' },
    ],
  },
  {
    title: 'Λειτουργικά έξοδα (ισχύουν και στα δύο) €/έτος',
    fields: [
      { key: 'utilities', label: 'Ρεύμα, νερό, internet' },
      { key: 'cleaning', label: 'Καθαρισμοί, ιματισμός' },
      { key: 'maintenance', label: 'Συντήρηση, πισίνα, κήπος' },
      { key: 'insurance', label: 'Ασφάλεια ακινήτου' },
      { key: 'otherRunning', label: 'Λοιπά λειτουργικά' },
    ],
  },
  {
    title: 'Έξοδα εταιρείας',
    fields: [
      { key: 'efkaMonthly', label: 'ΕΦΚΑ διαχειριστή / μήνα (€)', hint: 'Εκτίμηση' },
      { key: 'accountant', label: 'Λογιστής / έτος (€)', hint: 'Εκτίμηση' },
      { key: 'chamber', label: 'ΓΕΜΗ, επιμελητήριο / έτος (€)', hint: 'Εκτίμηση' },
      { key: 'businessLevy', label: 'Τέλος επιτηδεύματος / έτος (€)', hint: 'Υπό κατάργηση, επιβεβαίωσε' },
      { key: 'bank', label: 'Τράπεζα / έτος (€)', hint: 'Εκτίμηση' },
      { key: 'software', label: 'Τιμολόγηση, myDATA / έτος (€)', hint: 'Εκτίμηση' },
      { key: 'otherCompany', label: 'Άλλα έξοδα εταιρείας / έτος (€)' },
      { key: 'setupCost', label: 'Εφάπαξ κόστος σύστασης (€)', hint: 'Και μεταβίβασης, αν υπάρχει' },
      { key: 'setupYears', label: 'Έτη επιμερισμού του εφάπαξ' },
      { key: 'depreciation', label: 'Αποσβέσεις / έτος (€)', hint: 'Αν η βίλα ανήκει στην εταιρεία' },
      { key: 'ownerRent', label: 'Ενοίκιο εταιρείας προς ιδιοκτήτη (€)', hint: 'Αν η βίλα μένει στο όνομά σου' },
    ],
  },
  {
    title: 'Συντελεστές',
    fields: [
      { key: 'vatPct', label: 'ΦΠΑ διαμονής %', hint: '0 αν υπάρχει απαλλαγή' },
      { key: 'inputVatPct', label: 'ΦΠΑ στα λειτουργικά έξοδα %' },
      { key: 'managerVatPct', label: 'ΦΠΑ στην προμήθεια διαχείρισης %', hint: 'Περιλαμβάνεται στο ποσό της προμήθειας' },
      { key: 'platformVatPct', label: 'ΦΠΑ στην προμήθεια πλατφόρμας %', hint: '0 για ξένη πλατφόρμα (αντίστροφη χρέωση)' },
      { key: 'municipalPct', label: 'Τέλος παρεπιδημούντων %' },
      { key: 'corporatePct', label: 'Φόρος εταιρείας %' },
      { key: 'dividendPct', label: 'Φόρος μερίσματος %' },
    ],
  },
];

function isPlatformTaxable(platform: Platform | null | undefined): boolean {
  if (!platform) return false;
  const val: unknown = platform.tax_able;
  return val === true || val === 1 || val === '1' || val === 'true' || val === 't';
}

function fmt(n: number) {
  return (Math.round(n) || 0).toLocaleString('el-GR', { maximumFractionDigits: 0 });
}

export default function CompanyComparisonPage() {
  const { theme, financeHouseId } = useAuth();
  const [houses, setHouses] = useState<{ house_aid: number; house_name: string }[]>([]);

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [taxItems, setTaxItems] = useState<TaxKlimakaItem[]>([]);
  const [taxKlimaka, setTaxKlimaka] = useState<TaxKlimaka[]>([]);
  const [houseOwners, setHouseOwners] = useState<HouseOwnerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [typed, setTyped] = useState<Partial<Record<FieldKey, string>>>({});
  // The house whose typed values are currently loaded (typed values are kept per house)
  const [restoredFor, setRestoredFor] = useState<number | null>(null);

  const currentYear = new Date().getFullYear();

  useEffect(() => {
    if (financeHouseId === null) return;
    let loaded: Partial<Record<FieldKey, string>> = {};
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}:${financeHouseId}`);
      if (saved) loaded = JSON.parse(saved);
    } catch { /* storage unavailable */ }
    setTyped(loaded);
    setRestoredFor(financeHouseId);
  }, [financeHouseId]);

  useEffect(() => {
    if (financeHouseId === null || restoredFor !== financeHouseId) return;
    try {
      localStorage.setItem(`${STORAGE_KEY}:${financeHouseId}`, JSON.stringify(typed));
    } catch { /* storage unavailable */ }
  }, [typed, restoredFor, financeHouseId]);

  useEffect(() => {
    async function fetchData() {
      try {
        const res = await fetch(`/api/reservations?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        setReservations(json.reservations || []);
        setHouses(json.houses || []);
        setTaxItems(json.taxKlimakaItems || []);
        setTaxKlimaka(json.taxKlimaka || []);
        setHouseOwners(json.houseOwners || []);
      } catch (err) {
        console.error('Fetch error:', err);
        setError(true);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  // Starting values taken from this year's taxable reservations
  const defaults = useMemo<ComparisonInput>(() => {
    let revenue = 0, days = 0, platform = 0, manager = 0;
    reservations.forEach(r => {
      if (r.canceled || !isPlatformTaxable(r.platforms)) return;
      if (r.f_house_aid !== financeHouseId) return;
      if (!r.start_date?.startsWith(String(currentYear))) return;
      const fee = Number(r.fee || 0);
      const resDays = Math.round((new Date(r.end_date).getTime() - new Date(r.start_date).getTime()) / 86400000);
      if (fee <= 0 || !(resDays > 0)) return;
      const platComm = fee * Number(r.platforms?.plat_commission || 0);
      revenue += fee;
      days += resDays;
      platform += platComm;
      manager += (fee - platComm) * Number(r.platforms?.commission || 0);
    });
    if (revenue <= 0) return DEFAULTS;
    return {
      ...DEFAULTS,
      revenue: Math.round(revenue),
      days,
      platformPct: Math.round(platform / revenue * 1000) / 10,
      managerPct: Math.round(manager / (revenue - platform) * 1000) / 10,
    };
  }, [reservations, financeHouseId, currentYear]);

  const input = useMemo(() => {
    const result = { ...defaults };
    (Object.keys(typed) as FieldKey[]).forEach(key => {
      const value = Number(typed[key]);
      if (typed[key] !== '' && Number.isFinite(value) && value >= 0) result[key] = value;
    });
    return result;
  }, [defaults, typed]);

  const individualTax = useMemo(
    () => ({ items: taxItems, scales: taxKlimaka, year: currentYear, houseId: financeHouseId, houseOwners }),
    [taxItems, taxKlimaka, currentYear, financeHouseId, houseOwners]
  );
  const discountPct = getTaxDiscountPercentage(taxKlimaka, currentYear);

  const result = useMemo(() => compareScenarios(input, individualTax), [input, individualTax]);
  const breakEven = useMemo(() => findBreakEven(input, individualTax), [input, individualTax]);

  const isDark = theme === 'dark';
  const panel = isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-300 text-slate-900';
  const muted = isDark ? 'text-slate-400' : 'text-slate-600';
  const line = isDark ? 'border-slate-800' : 'border-slate-200';
  const inputClass = `w-28 shrink-0 px-2.5 py-1 rounded-lg border text-sm font-bold text-right focus:outline-none focus:border-sky-500 ${
    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
  }`;
  const cell = 'px-2 sm:px-3 py-2 text-right whitespace-nowrap';

  const { individual, company, difference } = result;
  const companyWins = difference > 0;

  // [label, individual, company]; positive = money in, negative = money out, null = does not apply
  const breakdown: [string, number | null, number | null][] = [
    ['Έσοδα', input.revenue, input.revenue],
    ['ΦΠΑ εσόδων', null, -company.outputVat],
    ['Προμήθεια πλατφόρμας', -individual.platformComm, -company.platformComm],
    ['Προμήθεια διαχείρισης', -individual.managerComm, -company.managerComm],
    ['ΦΠΑ προμηθειών (συμψηφίζεται)', null, company.commissionVat],
    ['ΦΠΑ λειτουργικών (συμψηφίζεται)', null, company.runningVat],
    ['Λειτουργικά έξοδα', -individual.running, -(input.utilities + input.cleaning + input.maintenance + input.insurance + input.otherRunning)],
    ['Περιβαλλοντικό τέλος', -individual.envFee, -company.envFee],
    ['Τέλος παρεπιδημούντων', null, -company.municipal],
    ['Πάγια έξοδα εταιρείας', null, -company.fixed],
    ['Φόρος ενοικίων (ιδιώτη)', -individual.tax, null],
    ['Φόρος εταιρείας', null, -company.corporateTax],
    ['Φόρος μερίσματος', null, -company.dividendTax],
    ['Φόρος στο ενοίκιο που παίρνεις από την εταιρεία', null, input.ownerRent > 0 ? -company.rentTax : null],
  ];

  const money = (v: number | null) => v === null ? '—' : `${v < 0 ? '−' : ''}€${fmt(Math.abs(v))}`;

  return (
    <div className="h-full flex flex-col max-w-6xl mx-auto w-full overflow-hidden space-y-4">
      <div className={`p-3 sm:p-4 rounded-2xl border-2 shadow-md shrink-0 flex flex-wrap items-center justify-between gap-3 ${panel}`}>
        <h1 className="text-lg sm:text-2xl font-bold flex items-center gap-2">
          <Scale className="w-6 h-6 text-sky-500" />
          <span>Ιδιώτης ή Εταιρεία</span>
        </h1>
        <HouseSelect houses={houses} />
        {!loading && !error && (
          <div className={`px-3 py-1.5 rounded-xl text-sm font-extrabold border ${
            companyWins ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-500' : 'bg-amber-500/10 border-amber-500/40 text-amber-500'
          }`}>
            {companyWins ? 'Συμφέρει η εταιρεία' : 'Συμφέρει ως ιδιώτης'}: +€{fmt(Math.abs(difference))} / έτος
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto pb-20 min-h-0">
        {loading ? (
          <div className={`p-12 text-center text-sm ${muted}`}>Φόρτωση...</div>
        ) : error ? (
          <div className="p-12 text-center text-sm text-rose-500">Αποτυχία φόρτωσης δεδομένων.</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* Form */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className={muted}>Τα πεδία αποθηκεύονται σε αυτόν τον browser.</span>
                <button type="button" onClick={() => setTyped({})} className="flex items-center gap-1 font-bold text-sky-500 hover:underline cursor-pointer">
                  <RotateCcw className="w-3.5 h-3.5" /> Επαναφορά
                </button>
              </div>
              {SECTIONS.map(section => (
                <fieldset key={section.title} className={`p-4 rounded-2xl border space-y-2 ${panel}`}>
                  <legend className="px-1 text-xs font-bold text-sky-500">{section.title}</legend>
                  {section.fields.map(field => (
                    <label key={field.key} className="flex items-center justify-between gap-3 text-xs sm:text-sm">
                      <span>
                        {field.label}
                        {field.hint && <span className={`block text-[11px] ${muted}`}>{field.hint}</span>}
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={typed[field.key] ?? String(defaults[field.key])}
                        onChange={(e) => setTyped(prev => ({ ...prev, [field.key]: e.target.value }))}
                        className={inputClass}
                      />
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>

            {/* Results */}
            <div className="space-y-4">
              <table className={`w-full text-xs sm:text-sm tabular-nums rounded-2xl border ${panel}`}>
                <thead>
                  <tr className={`border-b ${line}`}>
                    <th className="px-2 sm:px-3 py-3 text-left">Ανά έτος</th>
                    <th className={cell}>Ιδιώτης</th>
                    <th className={cell}>Εταιρεία</th>
                  </tr>
                </thead>
                <tbody>
                  {breakdown.map(([label, a, b]) => (
                    <tr key={label} className={`border-b ${line}`}>
                      <td className="px-2 sm:px-3 py-2">{label}</td>
                      <td className={cell}>{money(a)}</td>
                      <td className={cell}>{money(b)}</td>
                    </tr>
                  ))}
                  <tr className="font-extrabold text-sm sm:text-base">
                    <td className="px-2 sm:px-3 py-3">Καθαρό στην τσέπη</td>
                    <td className={`${cell} ${companyWins ? '' : 'text-emerald-500'}`}>{money(individual.net)}</td>
                    <td className={`${cell} ${companyWins ? 'text-emerald-500' : ''}`}>{money(company.net)}</td>
                  </tr>
                </tbody>
              </table>

              <div className={`p-4 rounded-2xl border text-sm font-semibold ${panel}`}>
                {breakEven === null
                  ? 'Με αυτά τα έξοδα η εταιρεία δεν συμφέρει σε κανένα ύψος εσόδων έως €300.000.'
                  : <>Με αυτά τα έξοδα η εταιρεία αρχίζει να συμφέρει από έσοδα περίπου <b className="text-emerald-500">€{fmt(breakEven)}</b> τον χρόνο.</>}
              </div>

              <table className={`w-full text-xs sm:text-sm tabular-nums rounded-2xl border ${panel}`}>
                <thead>
                  <tr className={`border-b ${line}`}>
                    <th className={cell}>Έσοδα</th>
                    <th className={cell}>Ιδιώτης</th>
                    <th className={cell}>Εταιρεία</th>
                    <th className={cell}>Διαφορά</th>
                  </tr>
                </thead>
                <tbody>
                  {SAMPLE_REVENUES.map(revenue => {
                    const r = atRevenue(input, revenue, individualTax);
                    return (
                      <tr key={revenue} className={`border-b ${line}`}>
                        <td className={`${cell} font-bold`}>€{fmt(revenue)}</td>
                        <td className={cell}>{money(r.individual.net)}</td>
                        <td className={cell}>{money(r.company.net)}</td>
                        <td className={`${cell} font-bold ${r.difference > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                          {r.difference > 0 ? '+' : ''}{money(r.difference)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className={`p-4 rounded-2xl border text-[11px] sm:text-xs space-y-1 ${panel} ${muted}`}>
                <p className="font-bold">Τι υποθέτει ο υπολογισμός</p>
                <p>• Ιδιώτης: κλίμακα ενοικίων {currentYear} με έκπτωση {discountPct}%, χωρίς έκπτωση πραγματικών εξόδων.</p>
                <p>• Εταιρεία (π.χ. ΙΚΕ): τα έσοδα περιλαμβάνουν ΦΠΑ και όλο το καθαρό κέρδος διανέμεται ως μέρισμα.</p>
                <p>• Η προκαταβολή φόρου της εταιρείας δεν υπολογίζεται. Δεν είναι επιπλέον κόστος, αλλά δεσμεύει ρευστό.</p>
                <p>• Στη διαφορά διαφορετικού ύψους εσόδων τα πάγια έξοδα μένουν ίδια και οι ημέρες αλλάζουν αναλογικά.</p>
                <p>• Είναι εκτίμηση. Επιβεβαίωσε συντελεστές και δομή με λογιστή πριν αποφασίσεις.</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
