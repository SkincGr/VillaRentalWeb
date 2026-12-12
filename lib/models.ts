export interface House {
  house_aid: number;
  house_name: string;
  f_city_aid?: number;
  start_period_date?: string | null; // e.g. '05-15' or '2026-05-15'
  end_period_date?: string | null;   // e.g. '10-15' or '2026-10-15'
}

export interface HouseToPeriod {
  f_house_aid: number;
  start_month: number;
  start_day: number;
  end_month: number;
  end_day: number;
  efective_startyear: number;
  efective_endyear: number;
  created_at?: string;
}

export interface Platform {
  platform_id: number;
  name: string;
  commission: number;
  tax_able: boolean;
  payment_way?: number;
  plat_commission?: number;
}

export interface Nationality {
  nationality_aid: number;
  nationality: string;
  symbol?: string | null;
}

export interface Customer {
  custom_id: number;
  name: string;
  email?: string;
  phone?: string;
  f_nationallity_aid?: number;
  nationality?: Nationality | null;
}

export interface Owner {
  owner_aid: number;
  name: string;
  email?: string;
  phone?: string;
}

export interface Manager {
  manager_aid: number;
  name: string;
  email?: string | null;
  phone?: string | null;
}

export interface UserAccount {
  account_aid: number;
  email: string;
  role: 'OWNER' | 'MANAGER';
  f_owner_aid: number | null;
  f_manager_aid: number | null;
}

export interface HouseOwner {
  house_owners_id: number;
  f_owner_aid: number;
  f_house_aid: number;
  house_part: number | string; // percentage; numeric columns arrive as strings
}

export interface ManagerToHouse {
  manager_to_house_aid: number;
  f_manager_aid: number;
  f_house_aid: number;
}

export interface Reservation {
  reser_id: number;
  f_house_aid?: number;
  f_platform_id?: number;
  f_custom_id?: number;
  start_date: string;
  end_date: string;
  fee: number;
  num_of_visitors: number;
  kids: number;
  notes?: string;
  comments?: string;
  canceled: boolean;
  payed?: boolean;
  reservation_day?: string;
  advanced_payment?: number;
  rank?: number | null;
  customers?: Customer;
  platforms?: Platform;
  houses?: House;
}

export interface TaxKlimaka {
  tax_range_aid: number;
  start_date: string | null;
  end_date: string | null;
  is_company: boolean;
  fpa: number;
  discount: number;
}

export interface TaxKlimakaItem {
  tax_klimaka_items_aid: number;
  f_tax_klimaka_aid: number;
  from_amount: number;
  to_amount: number;
  pososto: number;
}

/** The individual (non-company) tax scale that is valid for the given income year. */
export function getIndividualTaxScale(taxKlimakaList: TaxKlimaka[] = [], year?: number): TaxKlimaka | undefined {
  const targetYear = year || new Date().getFullYear();
  const individual = (taxKlimakaList || [])
    .filter(tk => !tk.is_company)
    .sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
  const match = individual.find(tk => {
    const startYear = tk.start_date ? parseInt(tk.start_date.split('-')[0], 10) : 2000;
    const endYear = tk.end_date ? parseInt(tk.end_date.split('-')[0], 10) : 2099;
    return targetYear >= startYear && targetYear <= endYear;
  });
  return match ?? individual[0];
}

export function getTaxDiscountPercentage(taxKlimakaList: TaxKlimaka[] = [], year?: number): number {
  return Number(getIndividualTaxScale(taxKlimakaList, year)?.discount ?? 5);
}

// Used only when the database brackets are not available
function fallbackBrackets(year: number): Array<{ from_amount: number; to_amount: number; pososto: number }> {
  return year >= 2026
    ? [
        { from_amount: 0, to_amount: 12000, pososto: 15 },
        { from_amount: 12000, to_amount: 24000, pososto: 25 },
        { from_amount: 24000, to_amount: 36000, pososto: 35 },
        { from_amount: 36000, to_amount: Infinity, pososto: 45 }
      ]
    : [
        { from_amount: 0, to_amount: 12000, pososto: 15 },
        { from_amount: 12000, to_amount: 35000, pososto: 35 },
        { from_amount: 35000, to_amount: Infinity, pososto: 45 }
      ];
}

/** Progressive tax on rental income, using the scale and discount valid for the income year. */
export function calculateProgressiveTax(
  taxableGrossFee: number,
  items: TaxKlimakaItem[],
  taxKlimakaList: TaxKlimaka[],
  year?: number
): number {
  if (taxableGrossFee <= 0) return 0;
  const targetYear = year || new Date().getFullYear();

  // Subtract discount percentage from taxable amount:
  // e.g. 5% discount -> effective taxable = taxableGrossFee * (1 - discountPct / 100)
  const discountPct = getTaxDiscountPercentage(taxKlimakaList, targetYear);
  const effectiveTaxable = taxableGrossFee * (1 - discountPct / 100);

  if (effectiveTaxable <= 0) return 0;

  const scaleId = getIndividualTaxScale(taxKlimakaList, targetYear)?.tax_range_aid;
  const scaleItems = (items || []).filter(i => Number(i.f_tax_klimaka_aid) === Number(scaleId));
  const brackets = scaleItems.length > 0
    ? [...scaleItems].sort((a, b) => Number(a.from_amount) - Number(b.from_amount))
    : fallbackBrackets(targetYear);

  let totalTax = 0;
  for (const b of brackets) {
    const from = Number(b.from_amount);
    if (effectiveTaxable > from) {
      const taxableInBracket = Math.min(effectiveTaxable, Number(b.to_amount)) - from;
      totalTax += taxableInBracket * (Number(b.pososto) / 100);
    }
  }
  return totalTax;
}


/**
 * Default year to display: the current year, unless it has no pending
 * (non-canceled, not yet ended) reservations for the given house(s) — then the next year.
 */
export function getDefaultDisplayYear(
  reservations: Array<{ start_date?: string | null; end_date?: string | null; canceled?: boolean | null; f_house_aid?: number | null }>,
  houseFilter?: (houseId: number | null | undefined) => boolean
): number {
  const now = new Date();
  const currentYear = now.getFullYear();
  const todayStr = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const hasPending = reservations.some(r => {
    if (r.canceled || !r.start_date) return false;
    if (houseFilter && !houseFilter(r.f_house_aid)) return false;
    const startYear = parseInt(r.start_date.slice(0, 4), 10);
    if (startYear !== currentYear) return false;
    const end = (r.end_date || r.start_date).split('T')[0];
    return end >= todayStr;
  });

  return hasPending ? currentYear : currentYear + 1;
}
