'use client';

export const dynamic = 'force-dynamic';

import { useState, useEffect, useMemo } from 'react';
import { Calculator } from 'lucide-react';
import { Reservation, House, TaxKlimaka, TaxKlimakaItem, Platform, getTaxDiscountPercentage, calculateProgressiveTax } from '@/lib/models';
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

function fmt(n: number, decimals = 0) {
  return n.toLocaleString('el-GR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function pct(part: number, total: number) {
  return `${fmt(total > 0 ? (part / total) * 100 : 0, 1)}%`;
}

export default function IncomeProjectionPage() {
  const { theme, assignedHouseIds, selectedHouseId: globalSelectedHouseId } = useAuth();

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [houses, setHouses] = useState<House[]>([]);
  const [taxItems, setTaxItems] = useState<TaxKlimakaItem[]>([]);
  const [taxKlimaka, setTaxKlimaka] = useState<TaxKlimaka[]>([]);
  const [selectedHouseId, setSelectedHouseId] = useState<number | 'ALL'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [activeTab, setActiveTab] = useState<'revenue' | 'weeks'>('revenue');
  const [customRate, setCustomRate] = useState('');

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
      } catch (err) {
        console.error('Fetch error:', err);
        setError(true);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  useEffect(() => {
    if (globalSelectedHouseId) setSelectedHouseId(globalSelectedHouseId);
  }, [globalSelectedHouseId]);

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
      if (selectedHouseId !== 'ALL' && r.f_house_aid !== selectedHouseId) return;

      const year = parseInt((r.start_date || '').slice(0, 4), 10);
      if (!(year >= firstHistoryYear && year <= currentYear)) return;

      const resFee = Number(r.fee || 0);
      const resDays = diffDays(r.start_date, r.end_date);
      if (resFee <= 0 || resDays <= 0) return;

      const platComm = resFee * Number(r.platforms?.plat_commission || 0);
      const mgrComm = (resFee - platComm) * Number(r.platforms?.commission || 0);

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
  }, [reservations, selectedHouseId, assignedHouseIds, currentYear, firstHistoryYear]);

  const discountPct = getTaxDiscountPercentage(taxKlimaka, currentYear);
  // A positive value typed by the user replaces the historical average daily rate
  const hasCustomRate = Number(customRate) > 0;
  const dailyRate = hasCustomRate ? Number(customRate) : history.avgDailyRate;

  const { revenueRows, weekRows } = useMemo(() => {
    if (history.count === 0 || dailyRate <= 0) return { revenueRows: [], weekRows: [] };

    const buildRow = (revenue: number, days: number) => {
      const commissions = revenue * history.commissionRate;
      const tax = calculateProgressiveTax(revenue, taxItems, discountPct);
      const envFee = days * ENV_FEE_PER_DAY;
      return {
        revenue,
        days,
        weeks: days / 7,
        commissions,
        tax,
        envFee,
        income: revenue - commissions - tax - envFee,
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
  }, [history, dailyRate, taxItems, discountPct]);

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
          <label className="flex items-center gap-1.5 text-xs font-semibold">
            <span className={muted}>Βίλα</span>
            <select
              value={selectedHouseId}
              onChange={(e) => setSelectedHouseId(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
              className={`px-2.5 py-1 rounded-xl border text-xs sm:text-sm font-bold focus:outline-none cursor-pointer ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
              }`}
            >
              <option value="ALL">Όλες</option>
              {visibleHouses.map(h => (
                <option key={h.house_aid} value={h.house_aid}>{h.house_name}</option>
              ))}
            </select>
          </label>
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
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
