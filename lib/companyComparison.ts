// Yearly comparison: renting as an individual vs. through a company.
// Amounts are in EUR per year; all *Pct fields are percentages (22 = 22%).
import { TaxKlimaka, TaxKlimakaItem, HouseOwnerRow, calculateOwnersTax } from './models';

export interface ComparisonInput {
  revenue: number;          // what guests pay (VAT included when the company charges VAT)
  days: number;             // rented days
  platformPct: number;
  managerPct: number;       // applied to the amount left after the platform commission
  envFeePerDay: number;

  // Running costs, paid in both scenarios
  utilities: number;
  cleaning: number;
  maintenance: number;
  insurance: number;
  otherRunning: number;

  // Company only
  efkaMonthly: number;
  accountant: number;
  chamber: number;
  businessLevy: number;
  bank: number;
  software: number;
  otherCompany: number;
  setupCost: number;        // one-off, spread over setupYears
  setupYears: number;
  depreciation: number;     // deductible, not a cash payment
  ownerRent: number;        // rent the company pays to the owner of the villa

  // Rates
  vatPct: number;
  inputVatPct: number;      // VAT included in the running costs, offset by the company
  managerVatPct: number;    // VAT included in the manager commission, offset by the company
  platformVatPct: number;   // VAT included in the platform commission (0 under reverse charge)
  municipalPct: number;
  corporatePct: number;
  dividendPct: number;
}

export interface IndividualTax {
  items: TaxKlimakaItem[];
  scales: TaxKlimaka[];
  year: number;
  // With several owners each one is taxed on their own part of the amount
  houseId?: number | null;
  houseOwners?: HouseOwnerRow[];
}

function individualTax(amount: number, tax: IndividualTax): number {
  return calculateOwnersTax([{ houseId: tax.houseId, amount }], tax.houseOwners ?? [], tax.items, tax.scales, tax.year).total;
}

export function compareScenarios(i: ComparisonInput, tax: IndividualTax) {
  const platformComm = i.revenue * i.platformPct / 100;
  const managerComm = (i.revenue - platformComm) * i.managerPct / 100;
  const commissions = platformComm + managerComm;
  const envFee = i.days * i.envFeePerDay;
  const running = i.utilities + i.cleaning + i.maintenance + i.insurance + i.otherRunning;

  // Individual: taxed on gross rent, no actual expenses deducted
  const personalTax = individualTax(i.revenue, tax);
  const individual = {
    platformComm,
    managerComm,
    commissions,
    envFee,
    running,
    tax: personalTax,
    net: i.revenue - commissions - envFee - running - personalTax,
  };

  // Company: VAT, municipal fee, fixed costs, corporate tax, dividend tax
  const outputVat = i.revenue * i.vatPct / (100 + i.vatPct);
  // A company that charges VAT offsets the VAT contained in what it pays
  const includedVat = (amount: number, pct: number) => i.vatPct > 0 ? amount * pct / (100 + pct) : 0;
  const runningVat = includedVat(running, i.inputVatPct);
  const commissionVat = includedVat(managerComm, i.managerVatPct) + includedVat(platformComm, i.platformVatPct);
  const inputVat = runningVat + commissionVat;
  const netRevenue = i.revenue - outputVat;
  const runningNet = running - runningVat;
  const commissionsNet = commissions - commissionVat;
  const municipal = netRevenue * i.municipalPct / 100;
  const fixed =
    i.efkaMonthly * 12 + i.accountant + i.chamber + i.businessLevy + i.bank + i.software + i.otherCompany +
    i.setupCost / Math.max(1, i.setupYears);

  const profit = netRevenue - commissionsNet - runningNet - municipal - fixed - i.ownerRent - i.depreciation;
  const corporateTax = Math.max(0, profit) * i.corporatePct / 100;
  const dividend = Math.max(0, profit - corporateTax - envFee);
  const dividendTax = dividend * i.dividendPct / 100;
  const rentTax = individualTax(i.ownerRent, tax);
  const companyCash = netRevenue - commissionsNet - runningNet - municipal - fixed - i.ownerRent - envFee - corporateTax;

  const company = {
    outputVat,
    inputVat,
    netRevenue,
    platformComm,
    managerComm,
    commissions,
    commissionVat,
    runningVat,
    envFee,
    running: runningNet,
    municipal,
    fixed,
    profit,
    corporateTax,
    dividendTax,
    rentTax,
    net: companyCash - dividendTax + i.ownerRent - rentTax,
  };

  return { individual, company, difference: company.net - individual.net };
}

/** Same costs, different revenue; rented days scale with revenue (constant daily rate). */
export function atRevenue(i: ComparisonInput, revenue: number, tax: IndividualTax) {
  const days = i.revenue > 0 ? Math.ceil(revenue * i.days / i.revenue) : i.days;
  return compareScenarios({ ...i, revenue, days }, tax);
}

/** First revenue level (in steps of 500) at which the company leaves more money, or null. */
export function findBreakEven(i: ComparisonInput, tax: IndividualTax, maxRevenue = 300000): number | null {
  for (let revenue = 500; revenue <= maxRevenue; revenue += 500) {
    if (atRevenue(i, revenue, tax).difference > 0) return revenue;
  }
  return null;
}
