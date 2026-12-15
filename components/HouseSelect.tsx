'use client';

import { Building2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

/**
 * House picker of the financial analyses: one house, or "all" on the pages that ask for it (allowAll).
 * It shares its value with the house picker of the top bar.
 */
export default function HouseSelect({ houses, allowAll = false }: { houses: { house_aid: number; house_name: string }[]; allowAll?: boolean }) {
  const { financeHouseId, selectedHouseId, setSelectedHouseId, theme } = useAuth();
  const showAll = allowAll && houses.length > 1;
  const isDark = theme === 'dark';

  if (houses.length === 0) return null;

  return (
    <label className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
      isDark ? 'bg-slate-800/80 border-slate-700/80 text-slate-200' : 'bg-white border-slate-300 text-slate-800 shadow-sm'
    }`}>
      <Building2 className="w-3.5 h-3.5 text-violet-400" />
      <select
        value={showAll && selectedHouseId === 'ALL' ? 'ALL' : (financeHouseId ?? '')}
        onChange={(e) => setSelectedHouseId(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
        aria-label="Επιλογή Σπιτιού"
        className="bg-transparent outline-none cursor-pointer pr-2 font-bold"
      >
        {showAll && (
          <option value="ALL" className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}>Όλα τα Σπίτια</option>
        )}
        {houses.map(h => (
          <option key={h.house_aid} value={h.house_aid} className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}>
            {h.house_name?.trim()}
          </option>
        ))}
      </select>
    </label>
  );
}
