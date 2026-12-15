'use client';

export const dynamic = 'force-dynamic';

import { Fragment, useState, useEffect, useMemo } from 'react';
import { CalendarDays, TrendingUp, Receipt, Percent, Wallet, ShieldCheck, BarChart3, Trees, DollarSign } from 'lucide-react';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend
} from 'recharts';
import { TaxKlimaka, TaxKlimakaItem, getTaxDiscountPercentage, calculateOwnersTax, HouseOwnerRow } from '@/lib/models';
import { useAuth } from '@/context/AuthContext';
import HouseSelect from '@/components/HouseSelect';

// ── Types ─────────────────────────────────────────────────────────────────────
interface Expense {
  expenses_aid: number;
  f_house_aid: number | null;
  dateis: string | null;
  expense: number;
}

interface Platform {
  platform_id: number;
  name: string;
  commission: number;       // Manager commission rate
  plat_commission: number;  // Platform commission rate
  tax_able: boolean | number | string;
}

interface Reservation {
  reser_id: number;
  start_date: string;
  end_date: string;
  fee: number;
  canceled: boolean;
  f_house_aid?: number | null;
  platforms?: Platform | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function isPlatformTaxable(platform: Platform | null | undefined): boolean {
  if (!platform) return false;
  const val = platform.tax_able;
  return val === true || val === 1 || val === '1' || val === 'true' || val === 't';
}

function diffDays(start: string, end: string): number {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (isNaN(s) || isNaN(e)) return 0;
  return Math.max(0, Math.round(Math.abs(e - s) / (1000 * 60 * 60 * 24)));
}

function fmt(n: number) {
  return n.toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Main computation — identical logic to computePeriodFinancials in page.tsx
function computeYearFinancials(
  resList: Reservation[], 
  taxItems: TaxKlimakaItem[],
  taxKlimakaList: TaxKlimaka[] = [],
  targetYear?: number,
  houseOwners: HouseOwnerRow[] = []
) {
  let activeCount = 0;
  let nonTaxableCount = 0;
  let totalFee = 0;
  let taxableFee = 0;
  let totalDays = 0;
  let taxableDays = 0;
  let nonTaxableDays = 0;
  let totalPlatComm = 0;
  let totalMgrComm = 0;
  let totalNetFee = 0;
  const taxableByHouse = new Map<number | null, number>();

  resList.forEach(res => {
    if (res.canceled) return;

    activeCount++;
    const fee = Number(res.fee || 0);
    const platRate = Number(res.platforms?.plat_commission || 0);
    const mgrRate = Number(res.platforms?.commission || 0);
    const isTaxable = isPlatformTaxable(res.platforms);

    const days = diffDays(res.start_date, res.end_date);

    totalFee += fee;
    totalDays += days;

    if (isTaxable) {
      taxableFee += fee;
      taxableDays += days;
      const houseKey = res.f_house_aid ?? null;
      taxableByHouse.set(houseKey, (taxableByHouse.get(houseKey) || 0) + fee);
    } else {
      nonTaxableCount++;
      nonTaxableDays += days;
    }

    const platComm = fee * platRate;
    const remaining = fee - platComm;
    const mgrComm = remaining * mgrRate;
    const netFee = fee - platComm - mgrComm;

    totalPlatComm += platComm;
    totalMgrComm += mgrComm;
    totalNetFee += netFee;
  });

  const perivalon = taxableDays * 15;
  const totalCommissions = totalPlatComm + totalMgrComm + perivalon;
  const discountPct = getTaxDiscountPercentage(taxKlimakaList, targetYear);
  const effectiveTaxableAmount = discountPct > 0 ? taxableFee * (1 - discountPct / 100) : taxableFee;
  // Each owner pays tax on their own part of the taxable fee; the house pays the sum
  const tax = calculateOwnersTax(
    Array.from(taxableByHouse, ([houseId, amount]) => ({ houseId, amount })),
    houseOwners,
    taxItems,
    taxKlimakaList,
    targetYear
  ).total;
  const netIncomeAfterTax = totalNetFee - tax;
  const nonTaxableFee = totalFee - taxableFee;

  return {
    activeCount,
    nonTaxableCount,
    totalFee,
    taxableFee,
    nonTaxableFee,
    discountPct,
    effectiveTaxableAmount,
    totalDays,
    taxableDays,
    nonTaxableDays,
    totalPlatComm,
    totalMgrComm,
    perivalon,
    totalCommissions,
    totalNetFee,
    tax,
    netIncomeAfterTax
  };
}

type YearFinancials = ReturnType<typeof computeYearFinancials>;
interface HouseYearRow { houseId: number; name: string; fin: YearFinancials; expenses: number }

const SUM_KEYS = [
  'activeCount', 'nonTaxableCount', 'totalFee', 'taxableFee', 'nonTaxableFee', 'totalDays', 'taxableDays',
  'nonTaxableDays', 'totalPlatComm', 'totalMgrComm', 'perivalon', 'totalCommissions', 'totalNetFee', 'tax', 'netIncomeAfterTax',
] as const;

/**
 * The tax of every owner is computed on the sum of their taxable income from all houses, so it is split
 * back to the houses: each owner's tax goes to the houses in proportion to what each house gave them.
 */
function allocateTaxToHouses(
  taxableByHouse: Map<number, number>,
  houseOwners: HouseOwnerRow[],
  taxItems: TaxKlimakaItem[],
  taxKlimaka: TaxKlimaka[],
  year: number
): Map<number, number> {
  const parts = Array.from(taxableByHouse, ([houseId, amount]) => ({ houseId, amount }));
  const { owners } = calculateOwnersTax(parts, houseOwners, taxItems, taxKlimaka, year);
  const result = new Map<number, number>();
  for (const owner of owners) {
    if (!(owner.taxableFee > 0)) continue;
    for (const [houseId, amount] of Array.from(taxableByHouse)) {
      const shares = houseOwners.filter(ho => Number(ho.f_house_aid) === houseId);
      const part = shares.length === 0
        ? (owner.ownerId === null ? 100 : 0)
        : Number(shares.find(ho => Number(ho.f_owner_aid) === owner.ownerId)?.house_part || 0);
      const contribution = amount * part / 100;
      if (contribution > 0) result.set(houseId, (result.get(houseId) || 0) + owner.tax * contribution / owner.taxableFee);
    }
  }
  return result;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function YearlySummaryPage() {
  const { financeHouseId, selectedHouseId } = useAuth();
  const [houses, setHouses] = useState<{ house_aid: number; house_name: string }[]>([]);
  const [allReservations, setReservations] = useState<Reservation[]>([]);
  const [allExpenses, setExpenses] = useState<Expense[]>([]);
  const [taxItems, setTaxItems] = useState<TaxKlimakaItem[]>([]);
  const [taxKlimaka, setTaxKlimaka] = useState<TaxKlimaka[]>([]);
  const [houseOwners, setHouseOwners] = useState<HouseOwnerRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchAll() {
      setLoading(true);
      try {
        // Reuse the existing /api/reservations endpoint (includes taxKlimakaItems & taxKlimaka)
        const [resJson, expRes] = await Promise.all([
          fetch('/api/reservations', { cache: 'no-store' }).then(r => r.json()),
          fetch('/api/expenses', { cache: 'no-store' }).then(r => r.json()).catch(() => ({ expenses: [] })),
        ]);

        setReservations(resJson.reservations || []);
        setHouses(resJson.houses || []);
        setTaxItems(resJson.taxKlimakaItems || []);
        setTaxKlimaka(resJson.taxKlimaka || []);
        setHouseOwners(resJson.houseOwners || []);
        setExpenses(expRes.expenses || []);
      } finally {
        setLoading(false);
      }
    }
    fetchAll();
  }, []);

  // "All houses": one block per year with a row per house and the totals of the year
  const allHouses = selectedHouseId === 'ALL' && houses.length > 1;

  // Build one row per year
  const rows = useMemo(() => {
    const reservations = allHouses ? allReservations : allReservations.filter(r => r.f_house_aid === financeHouseId);
    const expenses = allHouses ? allExpenses : allExpenses.filter(e => e.f_house_aid === financeHouseId);
    const yearSet = new Set<number>();
    reservations.forEach(r => {
      const y = parseInt(r.start_date?.split('-')[0] || '0');
      if (y > 2000) yearSet.add(y);
    });
    expenses.forEach(e => {
      const y = parseInt((e.dateis || '').split('-')[0] || '0');
      if (y > 2000) yearSet.add(y);
    });

    const yearOf = (iso: string | null | undefined) => parseInt((iso || '').split('-')[0] || '0');

    return Array.from(yearSet).sort((a, b) => b - a).map(year => {
      const yearRes = reservations.filter(r => yearOf(r.start_date) === year);
      const yearExp = expenses.filter(e => yearOf(e.dateis) === year);

      if (!allHouses) {
        const fin = computeYearFinancials(yearRes, taxItems, taxKlimaka, year, houseOwners);
        return { year, fin, expenses: yearExp.reduce((s, e) => s + Number(e.expense || 0), 0), houseRows: [] as HouseYearRow[] };
      }

      // One row per house that has something this year; the tax is split back from the owners
      const houseRows: HouseYearRow[] = houses
        .map(h => ({
          houseId: h.house_aid,
          name: h.house_name?.trim() || `House #${h.house_aid}`,
          fin: computeYearFinancials(yearRes.filter(r => r.f_house_aid === h.house_aid), taxItems, taxKlimaka, year, houseOwners),
          expenses: yearExp.filter(e => e.f_house_aid === h.house_aid).reduce((s, e) => s + Number(e.expense || 0), 0),
        }))
        .filter(h => h.fin.activeCount > 0 || h.expenses > 0);

      const taxableByHouse = new Map(houseRows.map(h => [h.houseId, h.fin.taxableFee] as [number, number]).filter(([, amount]) => amount > 0));
      const taxByHouse = allocateTaxToHouses(taxableByHouse, houseOwners, taxItems, taxKlimaka, year);
      houseRows.forEach(h => {
        h.fin.tax = taxByHouse.get(h.houseId) || 0;
        h.fin.netIncomeAfterTax = h.fin.totalNetFee - h.fin.tax;
      });

      const fin = { ...computeYearFinancials([], taxItems, taxKlimaka, year, houseOwners) };
      for (const key of SUM_KEYS) fin[key] = houseRows.reduce((sum, h) => sum + h.fin[key], 0);
      return { year, fin, expenses: houseRows.reduce((sum, h) => sum + h.expenses, 0), houseRows };
    });
  }, [allReservations, allExpenses, allHouses, houses, financeHouseId, taxItems, taxKlimaka, houseOwners]);

  // Per owner (of the houses shown): their share of the money of each year, and their own tax
  const ownerRows = useMemo(() => {
    const scope = allHouses ? houses : houses.filter(h => h.house_aid === financeHouseId);
    const yearOf = (iso: string | null | undefined) => parseInt((iso || '').split('-')[0] || '0');
    return rows.map(row => {
      const perHouse = scope.map(h => ({
        houseId: h.house_aid,
        fin: computeYearFinancials(
          allReservations.filter(r => r.f_house_aid === h.house_aid && yearOf(r.start_date) === row.year),
          taxItems, taxKlimaka, row.year, houseOwners
        ),
        expenses: allExpenses
          .filter(e => e.f_house_aid === h.house_aid && yearOf(e.dateis) === row.year)
          .reduce((sum, e) => sum + Number(e.expense || 0), 0),
      })).filter(h => h.fin.activeCount > 0 || h.expenses > 0);

      const byOwner = new Map<number | null, { name: string; count: number; fee: number; expenses: number; commissions: number; netBeforeTax: number }>();
      for (const h of perHouse) {
        const shares = houseOwners.filter(ho => Number(ho.f_house_aid) === h.houseId);
        const list = shares.length > 0
          ? shares.map(ho => ({ id: Number(ho.f_owner_aid) as number | null, name: ho.owner_name?.trim() || `Ιδιοκτήτης ${ho.f_owner_aid}`, part: Number(ho.house_part) || 0 }))
          : [{ id: null as number | null, name: 'Χωρίς ιδιοκτήτη', part: 100 }];
        for (const o of list) {
          const f = o.part / 100;
          const entry = byOwner.get(o.id) ?? { name: o.name, count: 0, fee: 0, expenses: 0, commissions: 0, netBeforeTax: 0 };
          entry.count += h.fin.activeCount;
          entry.fee += h.fin.totalFee * f;
          entry.expenses += h.expenses * f;
          entry.commissions += h.fin.totalCommissions * f;
          entry.netBeforeTax += (h.fin.totalNetFee - h.expenses) * f;
          byOwner.set(o.id, entry);
        }
      }
      // every owner is taxed on their own part of the taxable income of all their houses
      const ownerTax = calculateOwnersTax(
        perHouse.filter(h => h.fin.taxableFee > 0).map(h => ({ houseId: h.houseId, amount: h.fin.taxableFee })),
        houseOwners, taxItems, taxKlimaka, row.year
      ).owners;
      const owners = Array.from(byOwner, ([id, e]) => ({
        id, ...e, net: e.netBeforeTax - (ownerTax.find(t => t.ownerId === id)?.tax || 0),
      })).sort((a, b) => a.name.localeCompare(b.name));
      return { year: row.year, owners, fin: row.fin, expenses: row.expenses };
    });
  }, [rows, allHouses, houses, financeHouseId, allReservations, allExpenses, taxItems, taxKlimaka, houseOwners]);

  // Grand totals
  const totals = useMemo(() => rows.reduce((acc, r) => ({
    activeCount:       acc.activeCount       + r.fin.activeCount,
    nonTaxableCount:   acc.nonTaxableCount   + r.fin.nonTaxableCount,
    totalDays:         acc.totalDays         + r.fin.totalDays,
    nonTaxableDays:    acc.nonTaxableDays    + r.fin.nonTaxableDays,
    totalFee:          acc.totalFee          + r.fin.totalFee,
    nonTaxableFee:     acc.nonTaxableFee     + r.fin.nonTaxableFee,
    totalCommissions:  acc.totalCommissions  + r.fin.totalCommissions,
    expenses:          acc.expenses          + r.expenses,
    tax:               acc.tax               + r.fin.tax,
    netIncomeAfterTax: acc.netIncomeAfterTax + r.fin.netIncomeAfterTax - r.expenses,
  }), {
    activeCount: 0, nonTaxableCount: 0,
    totalDays: 0, nonTaxableDays: 0,
    totalFee: 0, nonTaxableFee: 0,
    totalCommissions: 0, expenses: 0, tax: 0, netIncomeAfterTax: 0,
  }), [rows]);

  // Chart Data: ascending chronological order (e.g. 2015 -> 2026)
  const chartData = useMemo(() => {
    return [...rows]
      .sort((a, b) => a.year - b.year)
      .map(r => {
        const netIncome = r.fin.netIncomeAfterTax - r.expenses;
        return {
          year: r.year.toString(),
          totalFee: r.fin.totalFee,
          netIncome: netIncome,
        };
      });
  }, [rows]);

  return (
    <div className="h-full flex flex-col max-w-6xl mx-auto w-full overflow-hidden space-y-4">
      {/* ── FRAME 1: TOP FIXED FRAME (TITLE & KPI CARDS) ── */}
      <div className="p-4 rounded-2xl border-2 border-slate-800 bg-slate-900 text-white space-y-4 shadow-md shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-white tracking-wide flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-sky-400" />
            <span>Ανά Έτος</span>
          </h1>
          <HouseSelect houses={houses} allowAll />
        </div>
        <div>
          <p className="text-sm text-slate-400 mt-1">
            Ετήσια σύνοψη κρατήσεων, εξόδων, φόρων και καθαρού εισοδήματος
          </p>
        </div>

        {/* KPI Summary Cards */}
        {!loading && rows.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="glass-card p-4 rounded-2xl">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Συνολικά Έσοδα</span>
                <TrendingUp className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xl font-bold text-emerald-400">€{fmt(totals.totalFee)}</p>
            </div>
            <div className="glass-card p-4 rounded-2xl">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Commissions</span>
                <Percent className="w-4 h-4 text-rose-400" />
              </div>
              <p className="text-xl font-bold text-rose-400">€{fmt(totals.totalCommissions)}</p>
            </div>
            <div className="glass-card p-4 rounded-2xl">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Φόρος</span>
                <ShieldCheck className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-xl font-bold text-amber-400">€{fmt(totals.tax)}</p>
            </div>
            <div className="glass-card p-4 rounded-2xl">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Καθαρό Εισόδημα</span>
                <Wallet className="w-4 h-4 text-sky-400" />
              </div>
              <p className="text-xl font-bold text-sky-400">€{fmt(totals.netIncomeAfterTax)}</p>
            </div>
          </div>
        )}
      </div>

      {/* ── FRAME 2: BOTTOM SCROLLABLE FRAME (CHART & DATA TABLE) ── */}
      <div className="flex-1 overflow-y-auto overflow-x-auto pr-1 space-y-4 pb-20 min-h-0">

        {/* ── LINE CHART: GROSS REVENUE (FEE) VS NET INCOME ── */}
        {!loading && chartData.length > 0 && (
          <div className="glass-panel p-5 rounded-2xl border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-sky-400" />
                <h2 className="text-sm font-bold text-white tracking-wide">
                  Εξέλιξη Εσόδων & Καθαρού Εισοδήματος ανά Έτος
                </h2>
              </div>
            </div>

            <div className="h-64 sm:h-72 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} vertical={false} />
                  <XAxis
                    dataKey="year"
                    stroke="#94a3b8"
                    fontSize={12}
                    fontWeight={600}
                    tickLine={false}
                    axisLine={{ stroke: '#475569' }}
                  />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={11}
                    tickFormatter={(v) => `€${v >= 1000 ? (v / 1000) + 'k' : v}`}
                    tickLine={false}
                    axisLine={{ stroke: '#475569' }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                      boxShadow: '0 10px 25px -5px rgba(0,0,0,0.5)'
                    }}
                    formatter={(val: any) => [`€${fmt(Number(val))}`, '']}
                    labelFormatter={(label) => `Έτος: ${label}`}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Line
                    type="monotone"
                    dataKey="totalFee"
                    name="Συνολικά Έσοδα (Fee)"
                    stroke="#38bdf8"
                    strokeWidth={3}
                    dot={{ fill: '#38bdf8', r: 4, strokeWidth: 2, stroke: '#0f172a' }}
                    activeDot={{ r: 6, stroke: '#38bdf8', strokeWidth: 2, fill: '#fff' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="netIncome"
                    name="Καθαρό Εισόδημα"
                    stroke="#34d399"
                    strokeWidth={3}
                    dot={{ fill: '#34d399', r: 4, strokeWidth: 2, stroke: '#0f172a' }}
                    activeDot={{ r: 6, stroke: '#34d399', strokeWidth: 2, fill: '#fff' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="glass-panel rounded-2xl border border-slate-800">
          {loading ? (
          <div className="p-12 text-center">
            <div className="inline-block w-8 h-8 border-2 border-sky-400 border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-slate-400 text-sm">Φόρτωση δεδομένων...</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center text-slate-400">Δεν βρέθηκαν δεδομένα.</div>
        ) : (
          allHouses ? (
          <table className="w-full text-sm min-w-[800px]">
            <thead className="sticky top-0 z-10 bg-slate-900 shadow-md">
              <tr className="border-b-2 border-slate-800 bg-slate-900">
                <th className="bg-slate-900 text-left px-4 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Έτος</th>
                <th className="bg-slate-900 text-left px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Σπίτι</th>
                <th className="bg-slate-900 text-center px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Κρατήσεις</th>
                <th className="bg-slate-900 text-center px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Ημέρες</th>
                <th className="bg-slate-900 text-right px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Έσοδα (€)</th>
                <th className="bg-slate-900 text-right px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Έξοδα (€)</th>
                <th className="bg-slate-900 text-right px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Commission (€)</th>
                <th className="bg-slate-900 text-right px-4 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Net Income (€)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <Fragment key={row.year}>
                  {row.houseRows.map((h, idx) => {
                    const net = h.fin.netIncomeAfterTax - h.expenses;
                    return (
                      <tr key={h.houseId} className={`hover:bg-slate-800/40 ${idx === 0 ? 'border-t-2 border-slate-700' : 'border-t border-slate-800/60'}`}>
                        {idx === 0 && (
                          <td rowSpan={row.houseRows.length + 1} className="px-4 py-3 align-top border-r border-slate-800/60">
                            <span className="font-bold text-sky-400 text-base">{row.year}</span>
                          </td>
                        )}
                        <td className="px-3 py-2.5 font-semibold text-white">{h.name}</td>
                        <td className="px-3 py-2.5 text-center text-white">{h.fin.activeCount}</td>
                        <td className="px-3 py-2.5 text-center text-white">{h.fin.totalDays}</td>
                        <td className="px-3 py-2.5 text-right text-emerald-400 font-semibold">€{fmt(h.fin.totalFee)}</td>
                        <td className="px-3 py-2.5 text-right text-orange-400 font-medium">€{fmt(h.expenses)}</td>
                        <td className="px-3 py-2.5 text-right text-rose-400 font-medium">€{fmt(h.fin.totalCommissions)}</td>
                        <td className={`px-4 py-2.5 text-right font-bold ${net >= 0 ? 'text-sky-400' : 'text-red-400'}`}>€{fmt(net)}</td>
                      </tr>
                    );
                  })}
                  {(() => {
                    const net = row.fin.netIncomeAfterTax - row.expenses;
                    return (
                      <tr className="border-t border-slate-700 bg-slate-800/50">
                        <td className="px-3 py-2.5 font-bold text-white text-xs uppercase tracking-wide">Σύνολο {row.year}</td>
                        <td className="px-3 py-2.5 text-center font-bold text-white">{row.fin.activeCount}</td>
                        <td className="px-3 py-2.5 text-center font-bold text-white">{row.fin.totalDays}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-emerald-400">€{fmt(row.fin.totalFee)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-orange-400">€{fmt(row.expenses)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-rose-400">€{fmt(row.fin.totalCommissions)}</td>
                        <td className={`px-4 py-2.5 text-right font-bold ${net >= 0 ? 'text-sky-400' : 'text-red-400'}`}>€{fmt(net)}</td>
                      </tr>
                    );
                  })()}
                </Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-600 bg-slate-800/70">
                <td colSpan={2} className="px-4 py-3.5 font-bold text-white text-xs uppercase tracking-wide">Γενικό Σύνολο</td>
                <td className="px-3 py-3.5 text-center font-bold text-white">{totals.activeCount}</td>
                <td className="px-3 py-3.5 text-center font-bold text-white">{totals.totalDays}</td>
                <td className="px-3 py-3.5 text-right font-bold text-emerald-400">€{fmt(totals.totalFee)}</td>
                <td className="px-3 py-3.5 text-right font-bold text-orange-400">€{fmt(totals.expenses)}</td>
                <td className="px-3 py-3.5 text-right font-bold text-rose-400">€{fmt(totals.totalCommissions)}</td>
                <td className={`px-4 py-3.5 text-right font-bold text-base ${totals.netIncomeAfterTax >= 0 ? 'text-sky-400' : 'text-red-400'}`}>€{fmt(totals.netIncomeAfterTax)}</td>
              </tr>
            </tfoot>
          </table>
          ) : (
          <table className="w-full text-sm min-w-[900px]">
              <thead className="sticky top-0 z-10 bg-slate-900 shadow-md">
                <tr className="border-b-2 border-slate-800 bg-slate-900">
                  <th className="bg-slate-900 text-left px-4 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Έτος</th>

                  <th className="bg-slate-900 text-center px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Κρατήσεις</th>

                  <th className="bg-slate-900 text-center px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Ημέρες</th>

                  <th className="bg-slate-900 text-right px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Έσοδα (€)</th>

                  <th className="bg-slate-900 text-right px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Commissions (€)</th>

                  <th className="bg-slate-900 text-right px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Έξοδα (€)</th>
                  <th className="bg-slate-900 text-right px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Φόρος (€)</th>
                  <th className="bg-slate-900 text-right px-4 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Καθαρό Εισόδημα (€)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {rows.map((row, idx) => {
                  const netIncome = row.fin.netIncomeAfterTax - row.expenses;
                  return (
                    <tr
                      key={row.year}
                      className={`transition-colors hover:bg-slate-800/40 ${idx % 2 === 0 ? 'bg-slate-900/20' : ''}`}
                    >
                      {/* Year */}
                      <td className="px-4 py-3.5">
                        <span className="font-bold text-sky-400 text-base">{row.year}</span>
                      </td>

                      {/* Reservations (non-taxable) */}
                      <td className="px-3 py-3.5 text-center">
                        <span className="font-semibold text-white">{row.fin.activeCount}</span>
                        {row.fin.nonTaxableCount > 0 && (
                          <span className="text-slate-500 text-xs ml-1.5">({row.fin.nonTaxableCount})</span>
                        )}
                      </td>

                      {/* Days (non-taxable) */}
                      <td className="px-3 py-3.5 text-center">
                        <span className="font-semibold text-white">{row.fin.totalDays}</span>
                        {row.fin.nonTaxableDays > 0 && (
                          <span className="text-slate-500 text-xs ml-1.5">({row.fin.nonTaxableDays})</span>
                        )}
                      </td>

                      {/* Fee (non-taxable) */}
                      <td className="px-3 py-3.5 text-right">
                        <span className="font-semibold text-emerald-400">€{fmt(row.fin.totalFee)}</span>
                        {row.fin.nonTaxableFee > 0 && (
                          <div className="text-slate-500 text-xs">(€{fmt(row.fin.nonTaxableFee)})</div>
                        )}
                      </td>

                      {/* Commissions (Platform + Manager + Perivalon) */}
                      <td className="px-3 py-3.5 text-right">
                        <span className="text-rose-400 font-medium">€{fmt(row.fin.totalCommissions)}</span>
                        <div className="text-slate-600 text-[10px] mt-0.5">
                          Πλατφ: €{fmt(row.fin.totalPlatComm)} · Mgr: €{fmt(row.fin.totalMgrComm)} · Περιβ: €{fmt(row.fin.perivalon)}
                        </div>
                      </td>

                      {/* Expenses */}
                      <td className="px-3 py-3.5 text-right">
                        <span className="text-orange-400 font-medium">€{fmt(row.expenses)}</span>
                      </td>

                      {/* Tax (progressive) */}
                      <td className="px-3 py-3.5 text-right">
                        <span className="text-amber-400 font-medium">€{fmt(row.fin.tax)}</span>
                        {row.fin.taxableFee > 0 && (
                          <div className="text-slate-600 text-[10px] mt-0.5">επί €{fmt(row.fin.taxableFee)}</div>
                        )}
                      </td>

                      {/* Net Income After Tax & Expenses */}
                      <td className="px-4 py-3.5 text-right">
                        <span className={`font-bold text-base ${netIncome >= 0 ? 'text-sky-400' : 'text-red-400'}`}>
                          €{fmt(netIncome)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>

              {/* Totals Row */}
              <tfoot>
                <tr className="border-t-2 border-slate-700 bg-slate-800/50">
                  <td className="px-4 py-3.5">
                    <span className="font-bold text-white text-xs uppercase tracking-wide">Σύνολο</span>
                  </td>
                  <td className="px-3 py-3.5 text-center">
                    <span className="font-bold text-white">{totals.activeCount}</span>
                    {totals.nonTaxableCount > 0 && (
                      <span className="text-slate-500 text-xs ml-1.5">({totals.nonTaxableCount})</span>
                    )}
                  </td>
                  <td className="px-3 py-3.5 text-center">
                    <span className="font-bold text-white">{totals.totalDays}</span>
                    {totals.nonTaxableDays > 0 && (
                      <span className="text-slate-500 text-xs ml-1.5">({totals.nonTaxableDays})</span>
                    )}
                  </td>
                  <td className="px-3 py-3.5 text-right">
                    <span className="font-bold text-emerald-400">€{fmt(totals.totalFee)}</span>
                    {totals.nonTaxableFee > 0 && (
                      <div className="text-slate-500 text-xs">(€{fmt(totals.nonTaxableFee)})</div>
                    )}
                  </td>
                  <td className="px-3 py-3.5 text-right">
                    <span className="font-bold text-rose-400">€{fmt(totals.totalCommissions)}</span>
                  </td>
                  <td className="px-3 py-3.5 text-right">
                    <span className="font-bold text-orange-400">€{fmt(totals.expenses)}</span>
                  </td>
                  <td className="px-3 py-3.5 text-right">
                    <span className="font-bold text-amber-400">€{fmt(totals.tax)}</span>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <span className={`font-bold text-base ${totals.netIncomeAfterTax >= 0 ? 'text-sky-400' : 'text-red-400'}`}>
                      €{fmt(totals.netIncomeAfterTax)}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          )
        )}
      </div>

      {/* Per owner: the same table with an owner on every row */}
      {!loading && ownerRows.length > 0 && (
        <div className="glass-panel rounded-2xl border border-slate-800">
          <div className="px-4 pt-4 pb-2 text-sm font-bold text-white tracking-wide">Ανά Ιδιοκτήτη</div>
          <table className="w-full text-sm min-w-[800px]">
            <thead className="bg-slate-900">
              <tr className="border-b-2 border-slate-800">
                <th className="text-left px-4 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Έτος</th>
                <th className="text-left px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Ιδιοκτήτης</th>
                <th className="text-center px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Κρατήσεις</th>
                <th className="text-right px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Έσοδα (€)</th>
                <th className="text-right px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Έξοδα (€)</th>
                <th className="text-right px-3 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Commission (€)</th>
                <th className="text-right px-4 py-3 text-slate-400 font-semibold uppercase text-xs tracking-wider">Net Income (€)</th>
              </tr>
            </thead>
            <tbody>
              {ownerRows.map(row => (
                <Fragment key={row.year}>
                  {row.owners.map((o, idx) => (
                    <tr key={String(o.id)} className={`hover:bg-slate-800/40 ${idx === 0 ? 'border-t-2 border-slate-700' : 'border-t border-slate-800/60'}`}>
                      {idx === 0 && (
                        <td rowSpan={row.owners.length + 1} className="px-4 py-3 align-top border-r border-slate-800/60">
                          <span className="font-bold text-sky-400 text-base">{row.year}</span>
                        </td>
                      )}
                      <td className="px-3 py-2.5 font-semibold text-white">{o.name}</td>
                      <td className="px-3 py-2.5 text-center text-white">{o.count}</td>
                      <td className="px-3 py-2.5 text-right text-emerald-400 font-semibold">€{fmt(o.fee)}</td>
                      <td className="px-3 py-2.5 text-right text-orange-400 font-medium">€{fmt(o.expenses)}</td>
                      <td className="px-3 py-2.5 text-right text-rose-400 font-medium">€{fmt(o.commissions)}</td>
                      <td className={`px-4 py-2.5 text-right font-bold ${o.net >= 0 ? 'text-sky-400' : 'text-red-400'}`}>€{fmt(o.net)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-700 bg-slate-800/50">
                    <td className="px-3 py-2.5 font-bold text-white text-xs uppercase tracking-wide">Σύνολο {row.year}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-white">{row.fin.activeCount}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-emerald-400">€{fmt(row.fin.totalFee)}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-orange-400">€{fmt(row.expenses)}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-rose-400">€{fmt(row.fin.totalCommissions)}</td>
                    <td className={`px-4 py-2.5 text-right font-bold ${row.fin.netIncomeAfterTax - row.expenses >= 0 ? 'text-sky-400' : 'text-red-400'}`}>€{fmt(row.fin.netIncomeAfterTax - row.expenses)}</td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-600 bg-slate-800/70">
                <td colSpan={2} className="px-4 py-3.5 font-bold text-white text-xs uppercase tracking-wide">Γενικό Σύνολο</td>
                <td className="px-3 py-3.5 text-center font-bold text-white">{totals.activeCount}</td>
                <td className="px-3 py-3.5 text-right font-bold text-emerald-400">€{fmt(totals.totalFee)}</td>
                <td className="px-3 py-3.5 text-right font-bold text-orange-400">€{fmt(totals.expenses)}</td>
                <td className="px-3 py-3.5 text-right font-bold text-rose-400">€{fmt(totals.totalCommissions)}</td>
                <td className={`px-4 py-3.5 text-right font-bold text-base ${totals.netIncomeAfterTax >= 0 ? 'text-sky-400' : 'text-red-400'}`}>€{fmt(totals.netIncomeAfterTax)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Legend */}
      <div className="glass-panel p-4 rounded-xl border border-slate-800 text-xs text-slate-400 space-y-1.5">
        <p className="font-semibold text-slate-300 mb-2">📌 Σημειώσεις υπολογισμού</p>
        <p>• <span className="text-slate-300">Κρατήσεις / Ημέρες / Έσοδα σε παρένθεση</span> = μη φορολογητέα (platforms με <code>tax_able = false</code>)</p>
        <p>• <span className="text-slate-300">Commissions</span> = Platform commission + Manager commission + Περιβαλλοντικό τέλος (φορολ. ημέρες × €15)</p>
        <p>• <span className="text-slate-300">Φόρος</span> = Προοδευτική φορολογική κλίμακα επί των <strong>ακαθάριστων φορολογητέων εσόδων</strong> (όπως στα Οικονομικά Στοιχεία)</p>
      </div>
      </div>
    </div>
  );
}
