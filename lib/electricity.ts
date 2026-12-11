// Greek low-voltage residential electricity bill (meter without hourly telemetry).
// Prices in EUR. Annual charges are pro-rated by the days of the billing period.

export interface ElectricityInput {
  kwh: number;              // normal (day) zone
  kwhNight: number;         // reduced (night) zone
  kwh4m: number;            // day consumption of the whole 4 months; 0 = estimate from this period
  kwhNight4m: number;       // same for the night zone
  kva: number;              // agreed connection power
  days: number;             // billing period

  // Supply
  fixedPerMonth: number;    // per 30 days
  price: number;            // per day kWh
  priceNight: number;
  discountPct: number;      // discount on the supply energy charges, if not already in the prices
  fluctuationPerKwh: number;// fluctuation clause; negative for a credit

  // Regulated
  systemPerKwh: number;     // transmission (ADMIE)
  networkPerKva: number;    // distribution (DEDDIE), per kVA per year
  networkPerKwh: number;
  etmear: number;
  yko1: number;             // first 1600 kWh / 4 months
  yko2: number;             // next 400
  yko3: number;             // above 2000
  ykoNight2: number;
  ykoNight3: number;

  // Taxes
  efk: number;              // per kWh
  specialFeePct: number;    // 0.5 = 5‰
  vatPct: number;

  // ERT and municipality (no VAT)
  ertPerMonth: number;
  sqm: number;
  municipalFeePerSqm: number;   // per year
  municipalTaxPerSqm: number;   // per year
  zonePrice: number;            // objective value per m², for TAP
  ageFactor: number;
  tapPerMille: number;

  // Anything else on the bill; negative for credits
  otherWithVat: number;
  otherNoVat: number;
}

export type BillGroup = 'supply' | 'regulated' | 'taxes' | 'other';

export interface BillLine {
  key: string;
  group: BillGroup;
  label: string;
  amount: number;
  vatPct: number;
  vat: number;
  total: number;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** 4-month consumption that decides the YKO tiers. */
function fourMonthKwh(kwh: number, entered: number, days: number): number {
  const base = entered > 0 ? entered : (days > 0 ? kwh * 120 / days : 0);
  return days <= 120 ? Math.max(base, kwh) : base;
}

/**
 * YKO of this period: marginal tiers (1600 / 2000 kWh) on the 4-month consumption,
 * and the resulting average rate applied to the kWh of the period.
 */
function ykoCharge(kwh: number, base: number, r1: number, r2: number, r3: number): number {
  if (base <= 0) return 0;
  const fourMonths = Math.min(base, 1600) * r1
    + Math.max(0, Math.min(base, 2000) - 1600) * r2
    + Math.max(0, base - 2000) * r3;
  return kwh * fourMonths / base;
}

export function computeBill(i: ElectricityInput) {
  const days = i.days > 0 ? i.days : 0;
  const totalKwh = i.kwh + i.kwhNight;

  const lines: BillLine[] = [];
  const add = (key: string, group: BillGroup, label: string, value: number, vatPct: number) => {
    const amount = round2(value);
    const vat = round2(amount * vatPct / 100);
    lines.push({ key, group, label, amount, vatPct, vat, total: round2(amount + vat) });
  };

  const keep = 1 - i.discountPct / 100;
  const base = fourMonthKwh(i.kwh, i.kwh4m, days);
  const baseNight = fourMonthKwh(i.kwhNight, i.kwhNight4m, days);

  add('fixed', 'supply', 'Πάγιο προμήθειας', i.fixedPerMonth * days / 30, i.vatPct);
  add('energy', 'supply', 'Ενέργεια ημέρας', i.kwh * i.price * keep, i.vatPct);
  add('energyNight', 'supply', 'Ενέργεια νύχτας', i.kwhNight * i.priceNight * keep, i.vatPct);
  add('fluctuation', 'supply', 'Μηχανισμός διακύμανσης (ρήτρα)', totalKwh * i.fluctuationPerKwh, i.vatPct);

  add('system', 'regulated', 'Σύστημα Μεταφοράς (ΑΔΜΗΕ)', totalKwh * i.systemPerKwh, i.vatPct);
  add('networkPower', 'regulated', 'Δίκτυο Διανομής: ισχύς (ΔΕΔΔΗΕ)', i.kva * i.networkPerKva * days / 365, i.vatPct);
  add('networkEnergy', 'regulated', 'Δίκτυο Διανομής: ενέργεια (ΔΕΔΔΗΕ)', totalKwh * i.networkPerKwh, i.vatPct);
  add('yko', 'regulated', 'ΥΚΩ',
    ykoCharge(i.kwh, base, i.yko1, i.yko2, i.yko3) + ykoCharge(i.kwhNight, baseNight, i.yko1, i.ykoNight2, i.ykoNight3),
    i.vatPct);
  add('etmear', 'regulated', 'ΕΤΜΕΑΡ', totalKwh * i.etmear, i.vatPct);

  add('efk', 'taxes', 'ΕΦΚ', totalKwh * i.efk, i.vatPct);
  // 5‰ is charged on supply + regulated (without ETMEAR) + EFK, and carries no VAT
  const specialBase = lines.filter(l => l.key !== 'etmear').reduce((s, l) => s + l.amount, 0);
  add('special', 'taxes', 'Ειδικό Τέλος 5‰', specialBase * i.specialFeePct / 100, 0);

  const yearShare = days / 365;
  add('ert', 'other', 'ΕΡΤ', i.ertPerMonth * 12 * yearShare, 0);
  add('municipalFee', 'other', 'Δημοτικά τέλη', i.sqm * i.municipalFeePerSqm * yearShare, 0);
  add('municipalTax', 'other', 'Δημοτικός φόρος', i.sqm * i.municipalTaxPerSqm * yearShare, 0);
  add('tap', 'other', 'ΤΑΠ', i.sqm * i.zonePrice * i.ageFactor * i.tapPerMille / 1000 * yearShare, 0);
  add('otherWithVat', 'other', 'Άλλες χρεώσεις / πιστώσεις με ΦΠΑ', i.otherWithVat, i.vatPct);
  add('otherNoVat', 'other', 'Άλλες χρεώσεις / πιστώσεις χωρίς ΦΠΑ', i.otherNoVat, 0);

  const amount = round2(lines.reduce((s, l) => s + l.amount, 0));
  const vat = round2(lines.reduce((s, l) => s + l.vat, 0));
  const total = round2(amount + vat);

  return {
    lines,
    amount,
    vat,
    total,
    totalKwh,
    ykoBaseKwh: Math.round(base + baseNight),
    avgPerKwh: totalKwh > 0 ? total / totalKwh : null,
  };
}
