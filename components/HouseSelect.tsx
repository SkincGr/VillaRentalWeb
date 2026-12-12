'use client';

import { Building2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

/**
 * House picker of the financial analyses: always one house, never "all".
 * It shares its value with the house picker of the top bar.
 */
export default function HouseSelect({ houses }: { houses: { house_aid: number; house_name: string }[] }) {
  const { financeHouseId, setSelectedHouseId, theme } = useAuth();
  const isDark = theme === 'dark';

  if (houses.length === 0) return null;

  return (
    <label className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
      isDark ? 'bg-slate-800/80 border-slate-700/80 text-slate-200' : 'bg-white border-slate-300 text-slate-800 shadow-sm'
    }`}>
      <Building2 className="w-3.5 h-3.5 text-violet-400" />
      <select
        value={financeHouseId ?? ''}
        onChange={(e) => setSelectedHouseId(Number(e.target.value))}
        aria-label="Επιλογή Σπιτιού"
        className="bg-transparent outline-none cursor-pointer pr-2 font-bold"
      >
        {houses.map(h => (
          <option key={h.house_aid} value={h.house_aid} className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}>
            {h.house_name?.trim()}
          </option>
        ))}
      </select>
    </label>
  );
}
