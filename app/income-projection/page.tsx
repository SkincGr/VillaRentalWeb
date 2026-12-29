'use client';

export const dynamic = 'force-dynamic';

import { useState, useEffect, useMemo } from 'react';
import { Calculator, Wallet, X, Save } from 'lucide-react';
import { Reservation, House, TaxKlimaka, TaxKlimakaItem, Platform, calculateOwnersTax, HouseOwnerRow } from '@/lib/models';
import { useAuth } from '@/context/AuthContext';

const REVENUE_FROM = 10000;
const REVENUE_TO = 40000;
const REVENUE_STEP = 1000;
const WEEKS_FROM = 3;
const WEEKS_TO = 20;
const ENV_FEE_PER_DAY = 15;
const HISTORY_YEARS = 3;

function isPlatformTaxable(platform: Platform | null | undefined): boolean {
  if (!platform) return false;
  const val: unknown = platform.tax_able;
  return val === true || val === 1 || val === '1' || val === 'true' || val === 't';
}

function diffDays(start: string, end: string): number {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (isNaN(s) || isNaN(e)) return 0;
  return Math.max(0, Math.round((e - s) / (1000 * 60 * 60 * 24)));
}

// Running costs of one rental week (what the user types in the popup, per house)
const COST_FIELDS = [
  ['cleaning', 'Καθαρισμός'],
  ['housekeeper', 'House Keeper'],
  ['laundry', 'Καθαριστήριο'],
  ['electricity', 'Ηλεκτρικό'],
] as const;

type CostField = typeof COST_FIELDS[number][0];
type WeeklyCosts = Record<CostField, number>;
type CostForm = Record<CostField, string>;

const weeklyTotal = (c: Partial<WeeklyCosts> | undefined) =>
  c ? COST_FIELDS.reduce((sum, [field]) => sum + Number(c[field] || 0), 0) : 0;

function fmt(n: number, decimals = 0) {
  return n.toLocaleString('el-GR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function pct(part: number, total: number) {
  return `${fmt(total > 0 ? (part / total) * 100 : 0, 1)}%`;
}

export default function IncomeProjectionPage() {
  const { theme, assignedHouseIds, financeHouseId, setSelectedHouseId } = useAuth();

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [houses, setHouses] = useState<House[]>([]);
  const [taxItems, setTaxItems] = useState<TaxKlimakaItem[]>([]);
  const [taxKlimaka, setTaxKlimaka] = useState<TaxKlimaka[]>([]);
  const [houseOwners, setHouseOwners] = useState<HouseOwnerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [activeTab, setActiveTab] = useState<'revenue' | 'weeks'>('revenue');
  const [customRate, setCustomRate] = useState('');

  // Weekly running costs per house, saved in the database
  const [costs, setCosts] = useState<Record<number, WeeklyCosts>>({});
  const [showCosts, setShowCosts] = useState(false);
  const [costForms, setCostForms] = useState<Record<number, CostForm>>({});
  const [savingCosts, setSavingCosts] = useState(false);
  const [costsError, setCostsError] = useState('');

  const currentYear = new Date().getFullYear();
  const firstHistoryYear = currentYear - (HISTORY_YEARS - 1);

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
    loadCosts();
  }, []);

  async function loadCosts() {
    try {
      const res = await fetch('/api/house-costs', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const byHouse: Record<number, WeeklyCosts> = {};
      (json.costs || []).forEach((c: WeeklyCosts & { house_aid: number }) => {
        byHouse[c.house_aid] = { cleaning: c.cleaning, housekeeper: c.housekeeper, laundry: c.laundry, electricity: c.electricity };
      });
      setCosts(byHouse);
    } catch (err) {
      console.error('Costs fetch error:', err);
    }
  }

  const visibleHouses = assignedHouseIds.length > 0
    ? houses.filter(h => assignedHouseIds.includes(h.house_aid))
    : houses;

  // Average daily rate and commission rate from the taxable reservations of the last 3 years
  const history = useMemo(() => {
    let fee = 0;
    let days = 0;
    let commissions = 0;
    let count = 0;

    reservations.forEach(r => {
      if (r.canceled || !isPlatformTaxable(r.platforms)) return;
      if (assignedHouseIds.length > 0 && r.f_house_aid && !assignedHouseIds.includes(r.f_house_aid)) return;
      if (financeHouseId === null || r.f_house_aid !== financeHouseId) return;

      const year = parseInt((r.start_date || '').slice(0, 4), 10);
      if (!(year >= firstHistoryYear && year <= currentYear)) return;

      const resFee = Number(r.fee || 0);
      const resDays = diffDays(r.start_date, r.end_date);
      if (resFee <= 0 || resDays <= 0) return;

      const platComm = resFee * Number(r.platforms?.plat_commission || 0);
      const mgrComm = Math.max(0, (resFee - platComm) * Number(r.platforms?.commission || 0) - Number((r as { commis_discount?: number | string | null }).commis_discount || 0));

      fee += resFee;
      days += resDays;
      commissions += platComm + mgrComm;
      count++;
    });

    return {
      count,
      days,
      avgDailyRate: days > 0 ? fee / days : 0,
      commissionRate: fee > 0 ? commissions / fee : 0,
    };
  }, [reservations, financeHouseId, assignedHouseIds, currentYear, firstHistoryYear]);

  // A positive value typed by the user replaces the historical average daily rate
  const hasCustomRate = Number(customRate) > 0;
  const dailyRate = hasCustomRate ? Number(customRate) : history.avgDailyRate;

  // Cost of one rental week of the selected house
  const weeklyCost = financeHouseId !== null ? weeklyTotal(costs[financeHouseId]) : 0;

  const { revenueRows, weekRows } = useMemo(() => {
    if (history.count === 0 || dailyRate <= 0) return { revenueRows: [], weekRows: [] };

    const buildRow = (revenue: number, days: number) => {
      const commissions = revenue * history.commissionRate;
      // each owner of the house is taxed on their own part of the revenue
      const tax = calculateOwnersTax([{ houseId: financeHouseId, amount: revenue }], houseOwners, taxItems, taxKlimaka, currentYear).total;
      const envFee = days * ENV_FEE_PER_DAY;
      const income = revenue - commissions - tax - envFee;
      const expenses = (days / 7) * weeklyCost;
      return {
        revenue,
        days,
        weeks: days / 7,
        commissions,
        tax,
        envFee,
        income,
        expenses,
        finalAmount: income - expenses,
      };
    };

    const revenueRows = [];
    for (let revenue = REVENUE_FROM; revenue <= REVENUE_TO; revenue += REVENUE_STEP) {
      revenueRows.push(buildRow(revenue, Math.ceil(revenue / dailyRate)));
    }

    const weekRows = [];
    for (let weeks = WEEKS_FROM; weeks <= WEEKS_TO; weeks++) {
      const days = weeks * 7;
      weekRows.push(buildRow(days * dailyRate, days));
    }

    return { revenueRows, weekRows };
  }, [history, dailyRate, weeklyCost, taxItems, taxKlimaka, houseOwners, financeHouseId, currentYear]);

  function openCosts() {
    const forms: Record<number, CostForm> = {};
    visibleHouses.forEach(h => {
      const c = costs[h.house_aid];
      forms[h.house_aid] = Object.fromEntries(
        COST_FIELDS.map(([field]) => [field, c && c[field] ? String(c[field]) : ''])
      ) as CostForm;
    });
    setCostForms(forms);
    setCostsError('');
    setShowCosts(true);
  }

  async function saveCosts() {
    setSavingCosts(true);
    setCostsError('');
    try {
      for (const house of visibleHouses) {
        const form = costForms[house.house_aid];
        if (!form) continue;
        const res = await fetch('/api/house-costs', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ houseId: house.house_aid, ...Object.fromEntries(COST_FIELDS.map(([field]) => [field, Number(form[field] || 0)])) })
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
      }
      await loadCosts();
      setShowCosts(false);
    } catch (err: any) {
      setCostsError(err.message || 'Αποτυχία αποθήκευσης');
    } finally {
      setSavingCosts(false);
    }
  }

  const byWeeks = activeTab === 'weeks';
  const rows = byWeeks ? weekRows : revenueRows;

  const isDark = theme === 'dark';
  const panel = isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-300 text-slate-900';
  const muted = isDark ? 'text-slate-400' : 'text-slate-600';
  const th = `sticky top-0 px-2 sm:px-4 py-3 text-right font-bold ${isDark ? 'bg-slate-900 text-slate-300' : 'bg-slate-200 text-slate-700'}`;
  const td = 'px-2 sm:px-4 py-2.5 text-right whitespace-nowrap';

  return (
    <div className="h-full flex flex-col max-w-6xl mx-auto w-full overflow-hidden space-y-4">
      <div className={`p-3 sm:p-4 rounded-2xl border-2 shadow-md shrink-0 space-y-3 ${panel}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg sm:text-2xl font-bold flex items-center gap-2">
            <Calculator className="w-6 h-6 text-sky-500" />
            <span>Προσομοίωση Εσόδων</span>
          </h1>
          {visibleHouses.length > 1 && <label className="flex items-center gap-1.5 text-xs font-semibold">
            <span className={muted}>Βίλα</span>
            <select
              value={financeHouseId ?? ''}
              onChange={(e) => setSelectedHouseId(Number(e.target.value))}
              className={`px-2.5 py-1 rounded-xl border text-xs sm:text-sm font-bold focus:outline-none cursor-pointer ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
              }`}
            >
              {visibleHouses.map(h => (
                <option key={h.house_aid} value={h.house_aid}>{h.house_name}</option>
              ))}
            </select>
          </label>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2" role="tablist">
            {([['revenue', 'Ανά Έσοδα'], ['weeks', 'Ανά Εβδομάδες']] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                onClick={() => setActiveTab(key)}
                className={`px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  activeTab === key
                    ? 'bg-sky-500 text-white border-sky-600 shadow-sm'
                    : isDark
                      ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white'
                      : 'bg-slate-200/80 border-slate-300 text-slate-700 hover:bg-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openCosts}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer ${
              isDark ? 'bg-slate-800/80 border-slate-700 text-amber-300 hover:text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>Έξοδα ανά εβδομάδα</span>
          </button>

          <div className="flex items-center gap-2 text-xs font-semibold">
            <label htmlFor="custom-rate" className={muted}>Νέα τιμή ημέρας €</label>
            <input
              id="custom-rate"
              type="number"
              inputMode="decimal"
              min="0"
              step="10"
              value={customRate}
              onChange={(e) => setCustomRate(e.target.value)}
              placeholder={history.avgDailyRate > 0 ? String(Math.round(history.avgDailyRate)) : ''}
              className={`w-24 px-2.5 py-1 rounded-xl border text-xs sm:text-sm font-bold text-right focus:outline-none focus:border-sky-500 ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
            {customRate !== '' && (
              <button type="button" onClick={() => setCustomRate('')} className="text-sky-500 hover:underline cursor-pointer">
                Επαναφορά
              </button>
            )}
          </div>
        </div>

        {rows.length > 0 && (
          <div className={`pt-2 border-t text-xs font-semibold flex flex-wrap gap-x-4 gap-y-1 ${isDark ? 'border-slate-800' : 'border-slate-200'} ${muted}`}>
            <span>Μέση τιμή ημέρας: <b className="text-emerald-500">€{fmt(history.avgDailyRate)}</b></span>
            {hasCustomRate && <span>Υπολογισμός με: <b className="text-sky-500">€{fmt(dailyRate)}/ημέρα</b></span>}
            <span>Μέσες προμήθειες: <b className="text-rose-500">{fmt(history.commissionRate * 100, 1)}%</b></span>
            <span>
              Έξοδα ανά εβδομάδα ενοικίασης:{' '}
              {weeklyCost > 0
                ? <b className="text-orange-500">€{fmt(weeklyCost, weeklyCost % 1 === 0 ? 0 : 2)}</b>
                : <b className="text-slate-500">δεν έχουν οριστεί</b>}
            </span>
            <span>Βάση: {history.count} φορολογητέες κρατήσεις, {history.days} ημέρες ({firstHistoryYear}–{currentYear})</span>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-auto pb-20 min-h-0">
        {loading ? (
          <div className={`p-12 text-center text-sm ${muted}`}>Φόρτωση...</div>
        ) : error ? (
          <div className="p-12 text-center text-sm text-rose-500">Αποτυχία φόρτωσης δεδομένων.</div>
        ) : rows.length === 0 ? (
          <div className={`p-12 text-center text-sm ${muted}`}>
            Δεν υπάρχουν φορολογητέες κρατήσεις την περίοδο {firstHistoryYear}–{currentYear} για να υπολογιστεί μέση τιμή ημέρας.
          </div>
        ) : (
          <table className={`w-full text-xs sm:text-sm tabular-nums rounded-2xl border ${panel}`}>
            <thead>
              <tr>
                {byWeeks && <th className={th}>Εβδομάδες</th>}
                <th className={th}>Έσοδα</th>
                {!byWeeks && <th className={th}>Μέρες</th>}
                {!byWeeks && <th className={th}>Εβδομάδες</th>}
                <th className={th}>Προμήθειες</th>
                <th className={th}>Φόρος</th>
                <th className={th} title="Προμήθειες + Φόρος + Περιβάλλον ως % των εσόδων">Κρατήσεις %</th>
                <th className={th} title="Φόρος ως % των εσόδων">Φόρος %</th>
                <th className={th}>Περιβάλλον</th>
                <th className={th}>Income</th>
                <th className={th} title="Κόστος εβδομάδας × εβδομάδες ενοικίασης">Έξοδα</th>
                <th className={th} title="Income − Έξοδα">Τελικό Ποσό</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={`${activeTab}-${row.days}-${row.revenue}`} className={`border-t ${isDark ? 'border-slate-800 hover:bg-slate-800/60' : 'border-slate-200 hover:bg-slate-100'}`}>
                  {byWeeks && <td className={`${td} font-bold`}>{fmt(row.weeks)}</td>}
                  <td className={`${td} font-bold`}>€{fmt(row.revenue)}</td>
                  {!byWeeks && <td className={td}>{fmt(row.days)}</td>}
                  {!byWeeks && <td className={td}>{fmt(row.weeks, 1)}</td>}
                  <td className={`${td} text-rose-500`}>€{fmt(row.commissions)}</td>
                  <td className={`${td} text-amber-500`}>€{fmt(row.tax)}</td>
                  <td className={`${td} text-rose-500`}>{pct(row.commissions + row.tax + row.envFee, row.revenue)}</td>
                  <td className={`${td} text-amber-500`}>{pct(row.tax, row.revenue)}</td>
                  <td className={`${td} text-teal-500`}>€{fmt(row.envFee)}</td>
                  <td className={`${td} font-extrabold text-emerald-500`}>
                    €{fmt(row.income)} <span className={`font-semibold text-[11px] ${muted}`}>({pct(row.income, row.revenue)})</span>
                  </td>
                  <td className={`${td} text-orange-500`}>€{fmt(row.expenses)}</td>
                  <td className={`${td} font-extrabold ${row.finalAmount >= 0 ? 'text-indigo-400' : 'text-rose-500'}`}>
                    €{fmt(row.finalAmount)} <span className={`font-semibold text-[11px] ${muted}`}>({pct(row.finalAmount, row.revenue)})</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showCosts && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className={`w-full max-w-2xl rounded-2xl border p-5 sm:p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto ${panel}`}>
            <div className="flex items-center justify-between border-b border-slate-800/60 pb-3">
              <div className="flex items-center gap-2.5">
                <Wallet className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold">Έξοδα ανά εβδομάδα ενοικίασης</h3>
                  <p className={`text-xs ${muted}`}>Ανά σπίτι, σε €. Χρησιμοποιούνται στον πίνακα για κάθε εβδομάδα ενοικίασης.</p>
                </div>
              </div>
              <button type="button" onClick={() => setShowCosts(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {visibleHouses.length === 0 ? (
              <p className={`text-sm py-6 text-center ${muted}`}>Δεν υπάρχει σπίτι για να καταχωρήσεις έξοδα.</p>
            ) : (
              <div className="space-y-3">
                {visibleHouses.map(house => {
                  const form = costForms[house.house_aid];
                  if (!form) return null;
                  const total = COST_FIELDS.reduce((sum, [field]) => sum + Number(form[field] || 0), 0);
                  return (
                    <div key={house.house_aid} className={`p-3.5 rounded-xl border space-y-3 ${isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-sm">{house.house_name?.trim()}</span>
                        <span className={`text-xs font-semibold ${muted}`}>
                          Σύνολο / εβδομάδα: <b className="text-orange-500 text-sm">€{fmt(total, total % 1 === 0 ? 0 : 2)}</b>
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {COST_FIELDS.map(([field, label]) => (
                          <label key={field} className="block text-xs font-semibold">
                            <span className={`block mb-1 ${muted}`}>{label}</span>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="1"
                              value={form[field]}
                              onChange={(e) => setCostForms(prev => ({ ...prev, [house.house_aid]: { ...prev[house.house_aid], [field]: e.target.value } }))}
                              placeholder="0"
                              className={`w-full px-2.5 py-2 rounded-xl border text-sm font-bold text-right focus:outline-none focus:border-amber-500 ${
                                isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                              }`}
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {costsError && <p className="text-xs font-semibold text-rose-500">Σφάλμα: {costsError}</p>}

            <div className="pt-3 border-t border-slate-800/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCosts(false)}
                className={`px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer ${isDark ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-slate-300 text-slate-700 hover:bg-slate-100'}`}
              >
                Ακύρωση
              </button>
              <button
                type="button"
                onClick={saveCosts}
                disabled={savingCosts || visibleHouses.length === 0}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{savingCosts ? 'Αποθήκευση...' : 'Αποθήκευση'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
