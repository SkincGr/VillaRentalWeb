'use client';

import { useState, useEffect } from 'react';
import { 
  Customer, 
  Platform, 
  House, 
  Owner,
  Manager,
  HouseOwner,
  ManagerToHouse,
  UserAccount,
  HouseToPeriod,
  Nationality
} from '@/lib/models';
import { masterApi, accountsApi } from '@/lib/masterApi';
import { useAuth } from '@/context/AuthContext';
import { 
  Users, 
  Globe, 
  Home as HomeIcon, 
  UserCheck, 
  Search, 
  Calendar, 
  Pencil, 
  Plus, 
  X, 
  Save, 
  RefreshCw, 
  Percent, 
  Flag,
  Check,
  AlertCircle,
  Briefcase,
  Link2,
  Trash2,
  KeyRound
} from 'lucide-react';

const MONTH_OPTIONS = [
  { val: 1, name: '01 - Ιανουάριος (January)' },
  { val: 2, name: '02 - Φεβρουάριος (February)' },
  { val: 3, name: '03 - Μάρτιος (March)' },
  { val: 4, name: '04 - Απρίλιος (April)' },
  { val: 5, name: '05 - Μάιος (May)' },
  { val: 6, name: '06 - Ιούνιος (June)' },
  { val: 7, name: '07 - Ιούλιος (July)' },
  { val: 8, name: '08 - Αύγουστος (August)' },
  { val: 9, name: '09 - Σεπτέμβριος (September)' },
  { val: 10, name: '10 - Οκτώβριος (October)' },
  { val: 11, name: '11 - Νοέμβριος (November)' },
  { val: 12, name: '12 - Δεκέμβριος (December)' },
];

/** Chips «name · share%»; a share total other than 100% on a house is flagged in the relations tab. */
function OwnerShares({
  shares,
  formatPart,
  emptyText
}: {
  shares: { label: string; part: number }[];
  formatPart: (part: number) => string;
  emptyText: string;
}) {
  if (shares.length === 0) {
    return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 font-bold text-xs">{emptyText}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {shares.map((s, i) => (
        <span key={i} className="px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 font-semibold text-xs">
          {s.label} · {formatPart(s.part)}
        </span>
      ))}
    </div>
  );
}

function AccountBadge({ account }: { account?: UserAccount }) {
  return account ? (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-semibold">
      <KeyRound className="w-3.5 h-3.5" />
      {account.email}
      {account.is_admin && <span className="px-1.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">ADMIN</span>}
    </span>
  ) : (
    <span className="text-slate-500">Χωρίς λογαριασμό</span>
  );
}

/** Login account section of the owner / manager forms. */
function AccountFields({
  isDark, existing, form, onChange, onDelete, busy, canSetAdmin = false
}: {
  isDark: boolean;
  existing?: UserAccount;
  form: { email: string; password: string; admin: boolean };
  onChange: (next: { email: string; password: string; admin: boolean }) => void;
  onDelete: () => void;
  busy: boolean;
  /** Only the system admin can make somebody else an admin (managers' accounts only) */
  canSetAdmin?: boolean;
}) {
  const inputClass = `w-full p-2.5 rounded-xl border font-normal ${
    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
  }`;
  return (
    <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sky-400 font-bold">
          <KeyRound className="w-4 h-4" />
          <span>Λογαριασμός εισόδου</span>
        </div>
        <span className={`px-2.5 py-1 rounded-lg font-bold border ${
          existing ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-slate-800 border-slate-700 text-slate-400'
        }`}>
          {existing ? 'Έχει λογαριασμό' : 'Χωρίς λογαριασμό'}
        </span>
      </div>
      <div>
        <label className="block font-semibold mb-1 text-slate-400">Email σύνδεσης</label>
        <input
          type="email"
          value={form.email}
          onChange={(e) => onChange({ ...form, email: e.target.value })}
          placeholder="login@example.com"
          autoComplete="off"
          className={inputClass}
        />
      </div>
      <div>
        <label className="block font-semibold mb-1 text-slate-400">{existing ? 'Νέος κωδικός' : 'Κωδικός'}</label>
        <input
          type="password"
          value={form.password}
          onChange={(e) => onChange({ ...form, password: e.target.value })}
          placeholder={existing ? 'Άφησέ το κενό για να μείνει ο ίδιος' : 'Τουλάχιστον 8 χαρακτήρες'}
          autoComplete="new-password"
          className={inputClass}
        />
      </div>
      {canSetAdmin && (
        <label className="flex items-start gap-2 p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 cursor-pointer">
          <input
            type="checkbox"
            checked={form.admin}
            onChange={(e) => onChange({ ...form, admin: e.target.checked })}
            className="mt-0.5 accent-amber-500"
          />
          <span>
            <span className="font-bold text-amber-300">Admin συστήματος</span>
            <span className="block text-[11px] text-slate-400">Βλέπει και κάνει τα πάντα, σε όλα τα σπίτια.</span>
          </span>
        </label>
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-slate-500">
          Τα σπίτια που βλέπει ορίζονται από το tab «Σχέσεις Σπιτιών».
        </p>
        {existing && (
          <button
            type="button"
            onClick={onDelete}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-red-400 hover:bg-red-500/10 border border-red-500/30 font-bold cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Διαγραφή λογαριασμού</span>
          </button>
        )}
      </div>
    </div>
  );
}

const READ_ONLY_HINT = 'Τα γενικά δεδομένα τα αλλάζει μόνο ο διαχειριστής';

export default function MasterDataPage() {
  const { theme, role, managerId, isAdmin } = useAuth();
  const isDark = theme === 'dark';
  // Login accounts are handed out by managers only
  const canManageAccounts = role === 'MANAGER';
  // The general data are changed by the manager only; everybody else just looks at them
  const canEdit = role === 'MANAGER';

  const [activeTab, setActiveTab] = useState<'customers' | 'platforms' | 'nationalities' | 'houses' | 'owners' | 'managers' | 'relations'>('customers');

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [nationalities, setNationalities] = useState<Nationality[]>([]);
  const [houses, setHouses] = useState<House[]>([]);
  const [housePeriods, setHousePeriods] = useState<HouseToPeriod[]>([]);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [managers, setManagers] = useState<Manager[]>([]);
  const [houseOwners, setHouseOwners] = useState<HouseOwner[]>([]);
  const [managerHouses, setManagerHouses] = useState<ManagerToHouse[]>([]);
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modals state
  const [editingCustomer, setEditingCustomer] = useState<Customer | null | 'NEW'>(null);
  const [editingPlatform, setEditingPlatform] = useState<Platform | null | 'NEW'>(null);
  const [editingNationality, setEditingNationality] = useState<Nationality | null | 'NEW'>(null);
  const [editingHouse, setEditingHouse] = useState<{ house: House | 'NEW'; period?: HouseToPeriod } | null>(null);
  const [editingOwner, setEditingOwner] = useState<Owner | null | 'NEW'>(null);
  const [editingManager, setEditingManager] = useState<Manager | null | 'NEW'>(null);
  const [editingRelations, setEditingRelations] = useState<House | null>(null);

  // Quick nationality sub-modal from customer form
  const [showQuickNationalityModal, setShowQuickNationalityModal] = useState(false);
  const [quickNationalityName, setQuickNationalityName] = useState('');
  const [quickNationalitySymbol, setQuickNationalitySymbol] = useState('');

  // Form states
  const [customerForm, setCustomerForm] = useState({ name: '', email: '', phone: '', f_nationallity_aid: '' });
  const [platformForm, setPlatformForm] = useState({ name: '', commission: 0, plat_commission: 0, tax_able: true });
  const [nationalityForm, setNationalityForm] = useState({ nationality: '', symbol: '' });
  const [houseForm, setHouseForm] = useState({
    house_name: '',
    start_day: 15,
    start_month: 5,
    end_day: 20,
    end_month: 10,
    efective_startyear: 2000,
    efective_endyear: 2099
  });
  const [ownerForm, setOwnerForm] = useState({ name: '', email: '', phone: '' });
  const [managerForm, setManagerForm] = useState({ name: '', email: '', phone: '' });
  // Login account (email + password) typed in the owner / manager form
  const [accountForm, setAccountForm] = useState({ email: '', password: '', admin: false });
  // Owners of the house being edited (part in %, as typed) and the managers that supervise it
  const [relationsForm, setRelationsForm] = useState<{ owners: { ownerId: string; part: string }[]; managerIds: number[] }>({
    owners: [],
    managerIds: []
  });

  useEffect(() => {
    fetchAllMasterData();
  }, []);

  const isErrorToast = (msg: string) => /^Σφάλμα|χρειάζεται|πρέπει|Συμπλήρωσε|Μη έγκυρ/.test(msg);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    // errors stay longer: they are what the user has to read and act on
    setTimeout(() => setToastMessage(null), isErrorToast(msg) ? 7000 : 3500);
  };

  async function fetchAllMasterData() {
    setLoading(true);
    try {
      const [custData, platData, natData, houseData, ownData, periodData, mgrData, houseOwnerData, mgrHouseData, accountData] = await Promise.all([
        masterApi.list('customers'),
        masterApi.list('platforms'),
        masterApi.list('nationality'),
        masterApi.list('houses'),
        masterApi.list('owners'),
        masterApi.list('house_to_periods'),
        masterApi.list('managers'),
        masterApi.list('house_owners'),
        masterApi.list('manager_to_house'),
        accountsApi.list().catch(() => [] as UserAccount[])
      ]);

      setCustomers(custData);
      setPlatforms(platData);
      setNationalities(natData);
      setHouses(houseData);
      setHousePeriods(periodData);
      setOwners(ownData);
      setManagers(mgrData);
      setHouseOwners(houseOwnerData);
      setManagerHouses(mgrHouseData);
      setAccounts(accountData);
    } catch (e) {
      console.error(e);
      showToast('Σφάλμα κατά τη φόρτωση δεδομένων');
    } finally {
      setLoading(false);
    }
  }

  // ── CUSTOMER SAVE ──────────────────────────────────────────────────────────
  const handleOpenCustomerModal = (customer?: Customer) => {
    if (customer) {
      setEditingCustomer(customer);
      setCustomerForm({
        name: customer.name || '',
        email: customer.email || '',
        phone: customer.phone || '',
        f_nationallity_aid: customer.f_nationallity_aid ? String(customer.f_nationallity_aid) : ''
      });
    } else {
      setEditingCustomer('NEW');
      setCustomerForm({ name: '', email: '', phone: '', f_nationallity_aid: '' });
    }
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerForm.name.trim()) return;

    setActionLoading(true);
    try {
      const payload: any = {
        name: customerForm.name.trim(),
        email: customerForm.email.trim() || null,
        phone: customerForm.phone.trim() || null,
        f_nationallity_aid: customerForm.f_nationallity_aid ? Number(customerForm.f_nationallity_aid) : null
      };

      if (editingCustomer === 'NEW') {
        await masterApi.insert('customers', payload);
        showToast('Ο πελάτης δημιουργήθηκε επιτυχώς!');
      } else if (editingCustomer) {
        await masterApi.update('customers', { custom_id: editingCustomer.custom_id }, payload);
        showToast('Ο πελάτης ενημερώθηκε επιτυχώς!');
      }

      setEditingCustomer(null);
      await fetchAllMasterData();
    } catch (err: any) {
      console.error(err);
      showToast(`Σφάλμα: ${err.message || 'Αποτυχία αποθήκευσης'}`);
    } finally {
      setActionLoading(false);
    }
  };

  // ── PLATFORM SAVE ──────────────────────────────────────────────────────────
  const handleOpenPlatformModal = (platform?: Platform) => {
    if (platform) {
      setEditingPlatform(platform);
      setPlatformForm({
        name: platform.name || '',
        commission: (platform.commission ?? 0) * 100,
        plat_commission: (platform.plat_commission ?? 0) * 100,
        tax_able: Boolean(platform.tax_able)
      });
    } else {
      setEditingPlatform('NEW');
      setPlatformForm({ name: '', commission: 15, plat_commission: 3, tax_able: true });
    }
  };

  const handleSavePlatform = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platformForm.name.trim()) return;

    setActionLoading(true);
    try {
      const payload: any = {
        name: platformForm.name.trim(),
        commission: Number(platformForm.commission || 0) / 100,
        plat_commission: Number(platformForm.plat_commission || 0) / 100,
        tax_able: platformForm.tax_able
      };

      if (editingPlatform === 'NEW') {
        await masterApi.insert('platforms', payload);
        showToast('Η πλατφόρμα δημιουργήθηκε επιτυχώς!');
      } else if (editingPlatform) {
        await masterApi.update('platforms', { platform_id: editingPlatform.platform_id }, payload);
        showToast('Η πλατφόρμα ενημερώθηκε επιτυχώς!');
      }

      setEditingPlatform(null);
      await fetchAllMasterData();
    } catch (err: any) {
      console.error(err);
      showToast(`Σφάλμα: ${err.message || 'Αποτυχία αποθήκευσης'}`);
    } finally {
      setActionLoading(false);
    }
  };

  // ── NATIONALITY SAVE ───────────────────────────────────────────────────────
  const handleOpenNationalityModal = (nat?: Nationality) => {
    if (nat) {
      setEditingNationality(nat);
      setNationalityForm({
        nationality: nat.nationality || '',
        symbol: nat.symbol || ''
      });
    } else {
      setEditingNationality('NEW');
      setNationalityForm({ nationality: '', symbol: '' });
    }
  };

  const handleSaveNationality = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nationalityForm.nationality.trim()) return;

    setActionLoading(true);
    try {
      const payload: any = {
        nationality: nationalityForm.nationality.trim(),
        symbol: nationalityForm.symbol.trim() || null
      };

      if (editingNationality === 'NEW') {
        await masterApi.insert('nationality', payload);
        showToast('Η εθνικότητα δημιουργήθηκε επιτυχώς!');
      } else if (editingNationality) {
        await masterApi.update('nationality', { nationality_aid: editingNationality.nationality_aid }, payload);
        showToast('Η εθνικότητα ενημερώθηκε επιτυχώς!');
      }

      setEditingNationality(null);
      await fetchAllMasterData();
    } catch (err: any) {
      console.error(err);
      showToast(`Σφάλμα: ${err.message || 'Αποτυχία αποθήκευσης'}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Quick Nationality Add from Customer Modal
  const handleSaveQuickNationality = async () => {
    if (!quickNationalityName.trim()) return;
    setActionLoading(true);
    try {
      const created = await masterApi.insert('nationality', {
        nationality: quickNationalityName.trim(),
        symbol: quickNationalitySymbol.trim() || null
      });
      if (created) {
        setNationalities(prev => [...prev, created].sort((a, b) => a.nationality.localeCompare(b.nationality)));
        setCustomerForm(prev => ({ ...prev, f_nationallity_aid: String(created.nationality_aid) }));
      }
      setShowQuickNationalityModal(false);
      setQuickNationalityName('');
      setQuickNationalitySymbol('');
      showToast('Η εθνικότητα προστέθηκε!');
    } catch (err: any) {
      showToast(`Σφάλμα: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // ── HOUSE & PERIOD SAVE ────────────────────────────────────────────────────
  const handleOpenHouseModal = (house?: House) => {
    if (house) {
      const period = housePeriods.find(p => p.f_house_aid === house.house_aid);
      setEditingHouse({ house, period });
      setHouseForm({
        house_name: house.house_name?.trim() || '',
        start_day: period?.start_day ?? 15,
        start_month: period?.start_month ?? 5,
        end_day: period?.end_day ?? 20,
        end_month: period?.end_month ?? 10,
        efective_startyear: period?.efective_startyear ?? 2000,
        efective_endyear: period?.efective_endyear ?? 2099
      });
    } else {
      setEditingHouse({ house: 'NEW' });
      setHouseForm({
        house_name: '',
        start_day: 15,
        start_month: 5,
        end_day: 20,
        end_month: 10,
        efective_startyear: 2000,
        efective_endyear: 2099
      });
    }
  };

  const handleSaveHouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!houseForm.house_name.trim()) return;

    setActionLoading(true);
    try {
      let targetHouseAid: number | null = null;

      if (editingHouse?.house === 'NEW') {
        const created = await masterApi.insert('houses', { house_name: houseForm.house_name.trim(), f_city_aid: 1 });
        targetHouseAid = created?.house_aid;
      } else if (editingHouse?.house) {
        targetHouseAid = editingHouse.house.house_aid;
        await masterApi.update('houses', { house_aid: targetHouseAid }, { house_name: houseForm.house_name.trim() });
      }

      // Save / Update house_to_periods
      if (targetHouseAid) {
        const periodPayload = {
          f_house_aid: targetHouseAid,
          start_day: Number(houseForm.start_day),
          start_month: Number(houseForm.start_month),
          end_day: Number(houseForm.end_day),
          end_month: Number(houseForm.end_month),
          efective_startyear: Number(houseForm.efective_startyear),
          efective_endyear: Number(houseForm.efective_endyear)
        };

        const existingPeriod = housePeriods.find(p => p.f_house_aid === targetHouseAid);
        if (existingPeriod) {
          await masterApi.update('house_to_periods', { f_house_aid: targetHouseAid }, periodPayload);
        } else {
          await masterApi.insert('house_to_periods', periodPayload);
        }
      }

      const isNewHouse = editingHouse?.house === 'NEW';
      showToast('Το σπίτι & η περίοδος αποθηκεύτηκαν επιτυχώς!');
      setEditingHouse(null);
      await fetchAllMasterData();

      // A new house still needs its owners and their shares: go straight to that form
      if (isNewHouse && targetHouseAid && canManageAccounts) {
        setEditingRelations({ house_aid: targetHouseAid, house_name: houseForm.house_name.trim() } as House);
        setRelationsForm({ owners: [], managerIds: managerId && !isAdmin ? [managerId] : [] });
      }
    } catch (err: any) {
      console.error(err);
      showToast(`Σφάλμα: ${err.message || 'Αποτυχία αποθήκευσης'}`);
    } finally {
      setActionLoading(false);
    }
  };

  // ── LOGIN ACCOUNTS (owner / manager) ───────────────────────────────────────
  const accountOf = (accountRole: 'OWNER' | 'MANAGER', personId: number) =>
    accounts.find(a => accountRole === 'OWNER' ? Number(a.f_owner_aid) === personId : Number(a.f_manager_aid) === personId);

  const openAccountForm = (accountRole: 'OWNER' | 'MANAGER', personId?: number) => {
    const existing = personId ? accountOf(accountRole, personId) : undefined;
    setAccountForm({ email: existing?.email || '', password: '', admin: existing?.is_admin === true });
  };

  /** Returns an error text when the typed account cannot be saved, otherwise null. */
  const accountFormError = (accountRole: 'OWNER' | 'MANAGER', personId?: number): string | null => {
    if (!canManageAccounts) return null;
    const email = accountForm.email.trim();
    const password = accountForm.password;
    const existing = personId ? accountOf(accountRole, personId) : undefined;
    if (!email && !password) return null;
    if (!email) return 'Συμπλήρωσε email για τον λογαριασμό εισόδου';
    if (!existing && !password) return 'Ο νέος λογαριασμός χρειάζεται κωδικό';
    if (password && password.length < 8) return 'Ο κωδικός πρέπει να έχει τουλάχιστον 8 χαρακτήρες';
    return null;
  };

  const saveAccountOf = async (accountRole: 'OWNER' | 'MANAGER', personId: number) => {
    if (!canManageAccounts || !accountForm.email.trim()) return;
    // the admin flag is the admin's to change; for everybody else it is left alone
    await accountsApi.save(accountRole, personId, accountForm.email.trim(), accountForm.password, isAdmin && accountRole === 'MANAGER' ? accountForm.admin : undefined);
  };

  const handleDeleteAccount = async (accountRole: 'OWNER' | 'MANAGER', personId: number) => {
    if (!window.confirm('Να διαγραφεί ο λογαριασμός εισόδου; Το πρόσωπο παραμένει στα δεδομένα.')) return;
    setActionLoading(true);
    try {
      await accountsApi.remove(accountRole, personId);
      setAccountForm({ email: '', password: '', admin: false });
      showToast('Ο λογαριασμός εισόδου διαγράφηκε');
      await fetchAllMasterData();
    } catch (err: any) {
      showToast(`Σφάλμα: ${err.message || 'Αποτυχία διαγραφής'}`);
    } finally {
      setActionLoading(false);
    }
  };

  // ── OWNER SAVE ─────────────────────────────────────────────────────────────
  const handleOpenOwnerModal = (owner?: Owner) => {
    if (owner) {
      setEditingOwner(owner);
      setOwnerForm({
        name: owner.name || '',
        email: owner.email || '',
        phone: owner.phone || ''
      });
      openAccountForm('OWNER', owner.owner_aid);
    } else {
      setEditingOwner('NEW');
      setOwnerForm({ name: '', email: '', phone: '' });
      openAccountForm('OWNER');
    }
  };

  const handleSaveOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerForm.name.trim()) return;

    const accountError = accountFormError('OWNER', editingOwner && editingOwner !== 'NEW' ? editingOwner.owner_aid : undefined);
    if (accountError) {
      showToast(accountError);
      return;
    }

    setActionLoading(true);
    try {
      const payload: any = {
        name: ownerForm.name.trim(),
        email: ownerForm.email.trim() || null,
        phone: ownerForm.phone.trim() || null
      };

      if (editingOwner === 'NEW') {
        const created = await masterApi.insert('owners', payload);
        if (created?.owner_aid) await saveAccountOf('OWNER', Number(created.owner_aid));
        showToast('Ο ιδιοκτήτης δημιουργήθηκε επιτυχώς!');
        // Created from the house relations form: add them to that house with the share still free
        if (editingRelations && created?.owner_aid) {
          const newOwnerId = String(created.owner_aid);
          const remaining = Math.max(0, Math.round((100 - relationsTotal) * 100) / 100);
          setRelationsForm(prev => ({
            ...prev,
            owners: [...prev.owners, { ownerId: newOwnerId, part: remaining > 0 ? String(remaining) : '' }]
          }));
        }
      } else if (editingOwner) {
        await masterApi.update('owners', { owner_aid: editingOwner.owner_aid }, payload);
        await saveAccountOf('OWNER', editingOwner.owner_aid);
        showToast('Ο ιδιοκτήτης ενημερώθηκε επιτυχώς!');
      }

      setEditingOwner(null);
      await fetchAllMasterData();
    } catch (err: any) {
      console.error(err);
      showToast(`Σφάλμα: ${err.message || 'Αποτυχία αποθήκευσης'}`);
    } finally {
      setActionLoading(false);
    }
  };

  // ── MANAGER SAVE ───────────────────────────────────────────────────────────
  const handleOpenManagerModal = (manager?: Manager) => {
    if (manager) {
      setEditingManager(manager);
      setManagerForm({
        name: manager.name?.trim() || '',
        email: manager.email?.trim() || '',
        phone: manager.phone?.trim() || ''
      });
      openAccountForm('MANAGER', manager.manager_aid);
    } else {
      setEditingManager('NEW');
      setManagerForm({ name: '', email: '', phone: '' });
      openAccountForm('MANAGER');
    }
  };

  const handleSaveManager = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managerForm.name.trim()) return;

    const accountError = accountFormError('MANAGER', editingManager && editingManager !== 'NEW' ? editingManager.manager_aid : undefined);
    if (accountError) {
      showToast(accountError);
      return;
    }

    setActionLoading(true);
    try {
      const payload: any = {
        name: managerForm.name.trim(),
        email: managerForm.email.trim() || null,
        phone: managerForm.phone.trim() || null
      };

      if (editingManager === 'NEW') {
        const created = await masterApi.insert('managers', payload);
        if (created?.manager_aid) await saveAccountOf('MANAGER', Number(created.manager_aid));
        showToast('Ο διαχειριστής δημιουργήθηκε επιτυχώς!');
      } else if (editingManager) {
        await masterApi.update('managers', { manager_aid: editingManager.manager_aid }, payload);
        await saveAccountOf('MANAGER', editingManager.manager_aid);
        showToast('Ο διαχειριστής ενημερώθηκε επιτυχώς!');
      }

      setEditingManager(null);
      await fetchAllMasterData();
    } catch (err: any) {
      console.error(err);
      showToast(`Σφάλμα: ${err.message || 'Αποτυχία αποθήκευσης'}`);
    } finally {
      setActionLoading(false);
    }
  };

  // ── HOUSE RELATIONS (owners with share + managers) ─────────────────────────
  const ownersOfHouse = (houseId: number) =>
    houseOwners
      .filter(ho => Number(ho.f_house_aid) === houseId)
      .map(ho => ({ owner: owners.find(o => o.owner_aid === Number(ho.f_owner_aid)), part: Number(ho.house_part) }));

  const managersOfHouse = (houseId: number) =>
    managerHouses
      .filter(mh => Number(mh.f_house_aid) === houseId)
      .map(mh => managers.find(m => m.manager_aid === Number(mh.f_manager_aid)))
      .filter((m): m is Manager => Boolean(m));

  const housesOfOwner = (ownerId: number) =>
    houseOwners
      .filter(ho => Number(ho.f_owner_aid) === ownerId)
      .map(ho => ({
        label: houses.find(h => h.house_aid === Number(ho.f_house_aid))?.house_name?.trim() || `#${ho.f_house_aid}`,
        part: Number(ho.house_part)
      }));

  const formatPart = (part: number) => `${Number.isInteger(part) ? part : part.toFixed(2)}%`;

  const handleOpenRelationsModal = (house: House) => {
    setEditingRelations(house);
    setRelationsForm({
      owners: houseOwners
        .filter(ho => Number(ho.f_house_aid) === house.house_aid)
        .map(ho => ({ ownerId: String(ho.f_owner_aid), part: String(Number(ho.house_part)) })),
      managerIds: managerHouses
        .filter(mh => Number(mh.f_house_aid) === house.house_aid)
        .map(mh => Number(mh.f_manager_aid))
    });
  };

  const relationsTotal = relationsForm.owners.reduce((sum, o) => sum + (Number(o.part) || 0), 0);
  const relationsOwnersValid =
    relationsForm.owners.every(o => o.ownerId && Number(o.part) > 0 && Number(o.part) <= 100) &&
    (relationsForm.owners.length === 0 || Math.abs(relationsTotal - 100) < 0.005);

  const addRelationOwner = () => {
    const taken = new Set(relationsForm.owners.map(o => o.ownerId));
    const free = owners.find(o => !taken.has(String(o.owner_aid)));
    const remaining = Math.max(0, Math.round((100 - relationsTotal) * 100) / 100);
    setRelationsForm(prev => ({
      ...prev,
      owners: [...prev.owners, { ownerId: free ? String(free.owner_aid) : '', part: remaining > 0 ? String(remaining) : '' }]
    }));
  };

  const updateRelationOwner = (index: number, patch: Partial<{ ownerId: string; part: string }>) =>
    setRelationsForm(prev => ({ ...prev, owners: prev.owners.map((o, i) => (i === index ? { ...o, ...patch } : o)) }));

  const removeRelationOwner = (index: number) =>
    setRelationsForm(prev => ({ ...prev, owners: prev.owners.filter((_, i) => i !== index) }));

  const splitRelationOwnersEqually = () =>
    setRelationsForm(prev => {
      const count = prev.owners.length;
      if (count === 0) return prev;
      const share = Math.floor(10000 / count) / 100;
      const last = Math.round((100 - share * (count - 1)) * 100) / 100;
      return { ...prev, owners: prev.owners.map((o, i) => ({ ...o, part: String(i === count - 1 ? last : share) })) };
    });

  const toggleRelationManager = (managerId: number) =>
    setRelationsForm(prev => ({
      ...prev,
      managerIds: prev.managerIds.includes(managerId)
        ? prev.managerIds.filter(id => id !== managerId)
        : [...prev.managerIds, managerId]
    }));

  const handleSaveRelations = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRelations || !relationsOwnersValid) return;

    setActionLoading(true);
    try {
      await masterApi.setHouseRelations(
        editingRelations.house_aid,
        relationsForm.owners.map(o => ({ ownerId: Number(o.ownerId), part: Number(o.part) })),
        relationsForm.managerIds
      );
      showToast('Οι σχέσεις του σπιτιού αποθηκεύτηκαν!');
      setEditingRelations(null);
      await fetchAllMasterData();
    } catch (err: any) {
      console.error(err);
      showToast(`Σφάλμα: ${err.message || 'Αποτυχία αποθήκευσης'}`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteManager = async () => {
    if (!editingManager || editingManager === 'NEW') return;
    const target = editingManager;
    if (!window.confirm(`Να διαγραφεί ο διαχειριστής «${target.name?.trim()}»; Διαγράφεται και ο λογαριασμός εισόδου του. Δεν μπορεί να αναιρεθεί.`)) return;
    setActionLoading(true);
    try {
      await masterApi.remove('managers', { manager_aid: target.manager_aid });
      showToast('Ο διαχειριστής διαγράφηκε');
      setEditingManager(null);
      await fetchAllMasterData();
    } catch (err: any) {
      showToast(`Σφάλμα: ${err.message || 'Αποτυχία διαγραφής'}`);
    } finally {
      setActionLoading(false);
    }
  };

  // ── FILTERED DATA ──────────────────────────────────────────────────────────
  const q = search.toLowerCase();

  const filteredCustomers = customers.filter(c => 
    !q || c.name.toLowerCase().includes(q) || (c.email && c.email.toLowerCase().includes(q)) || (c.phone && c.phone.includes(q)) || (c.nationality?.nationality && c.nationality.nationality.toLowerCase().includes(q))
  );

  const filteredPlatforms = platforms.filter(p => 
    !q || p.name.toLowerCase().includes(q)
  );

  const filteredNationalities = nationalities.filter(n =>
    !q || n.nationality.toLowerCase().includes(q) || (n.symbol && n.symbol.toLowerCase().includes(q))
  );

  const filteredHouses = houses.filter(h => 
    !q || (h.house_name && h.house_name.toLowerCase().includes(q))
  );

  const filteredOwners = owners.filter(o => 
    !q || (o.name && o.name.toLowerCase().includes(q)) || (o.email && o.email.toLowerCase().includes(q)) || (o.phone && o.phone.includes(q))
  );

  const filteredManagers = managers.filter(m =>
    !q || (m.name && m.name.toLowerCase().includes(q)) || (m.email && m.email.toLowerCase().includes(q)) || (m.phone && m.phone.includes(q))
  );

  // A house is searchable by its own name, its owners and its managers
  const filteredRelationHouses = houses.filter(h =>
    !q ||
    (h.house_name && h.house_name.toLowerCase().includes(q)) ||
    ownersOfHouse(h.house_aid).some(x => x.owner?.name?.toLowerCase().includes(q)) ||
    managersOfHouse(h.house_aid).some(m => m.name?.toLowerCase().includes(q))
  );

  // New Button text according to active Tab (the relations tab edits existing houses only)
  const getNewButtonLabel = () => {
    switch (activeTab) {
      case 'customers': return '+ Νέος Πελάτης';
      case 'platforms': return '+ Νέα Πλατφόρμα';
      case 'nationalities': return '+ Νέα Εθνικότητα';
      case 'houses': return '+ Νέο Σπίτι';
      case 'owners': return '+ Νέος Ιδιοκτήτης';
      case 'managers': return '+ Νέος Διαχειριστής';
      case 'relations': return null;
    }
  };

  const handleOpenNewActiveModal = () => {
    switch (activeTab) {
      case 'customers': handleOpenCustomerModal(); break;
      case 'platforms': handleOpenPlatformModal(); break;
      case 'nationalities': handleOpenNationalityModal(); break;
      case 'houses': handleOpenHouseModal(); break;
      case 'owners': handleOpenOwnerModal(); break;
      case 'managers': handleOpenManagerModal(); break;
    }
  };

  return (
    <div className="h-full flex flex-col max-w-6xl mx-auto w-full overflow-hidden space-y-4">
      {/* Toast feedback */}
      {/* Above the modals (z-50): messages of a form that stays open (errors) used to hide behind its backdrop */}
      {toastMessage && (
        <div className={`fixed top-5 right-5 z-[100] max-w-sm bg-slate-900 border text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-fade-in ${
          isErrorToast(toastMessage) ? 'border-red-500/60' : 'border-sky-500/50'
        }`}>
          {isErrorToast(toastMessage)
            ? <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            : <Check className="w-4 h-4 text-sky-400 shrink-0" />}
          <span className="text-xs font-bold">{toastMessage}</span>
        </div>
      )}

      {/* ── FRAME 1: TOP FIXED FRAME (TITLE, TABS, SEARCH & NEW BUTTON) ── */}
      <div className={`p-4 rounded-2xl border-2 shadow-md shrink-0 space-y-3.5 transition-colors ${
        isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-300 text-slate-900'
      }`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black tracking-wide flex items-center gap-2">
              <span>Master Data</span>
            </h1>
            <p className="text-xs text-slate-400">Διαχείριση & Επεξεργασία Πελατών, Πλατφορμών, Εθνικοτήτων, Σπιτιών, Ιδιοκτητών, Διαχειριστών & των σχέσεών τους</p>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            {/* Search Input */}
            <div className="relative flex-1 sm:w-60">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Αναζήτηση..."
                className={`w-full border rounded-xl pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:border-sky-500 transition-colors ${
                  isDark ? 'bg-slate-950 border-slate-700 text-slate-200 placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>

            {/* + New Button */}
            {getNewButtonLabel() && (
              <button
                type="button"
                onClick={handleOpenNewActiveModal}
                disabled={!canEdit}
                title={canEdit ? undefined : READ_ONLY_HINT}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white text-xs font-bold shadow-md shadow-sky-500/20 transition-all cursor-pointer shrink-0 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>{getNewButtonLabel()}</span>
              </button>
            )}
          </div>
        </div>

        {/* Tabs Bar */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/40 pt-3">
          <button
            onClick={() => { setActiveTab('customers'); setSearch(''); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'customers'
                ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20 ring-2 ring-sky-400/40'
                : isDark ? 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Πελάτες ({customers.length})</span>
          </button>

          <button
            onClick={() => { setActiveTab('platforms'); setSearch(''); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'platforms'
                ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20 ring-2 ring-sky-400/40'
                : isDark ? 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Πλατφόρμες ({platforms.length})</span>
          </button>

          <button
            onClick={() => { setActiveTab('nationalities'); setSearch(''); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'nationalities'
                ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20 ring-2 ring-sky-400/40'
                : isDark ? 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            <span>Εθνικότητες ({nationalities.length})</span>
          </button>

          <button
            onClick={() => { setActiveTab('houses'); setSearch(''); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'houses'
                ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20 ring-2 ring-sky-400/40'
                : isDark ? 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <HomeIcon className="w-3.5 h-3.5" />
            <span>Σπίτια ({houses.length})</span>
          </button>

          <button
            onClick={() => { setActiveTab('owners'); setSearch(''); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'owners'
                ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20 ring-2 ring-sky-400/40'
                : isDark ? 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Ιδιοκτήτες ({owners.length})</span>
          </button>

          <button
            onClick={() => { setActiveTab('managers'); setSearch(''); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'managers'
                ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20 ring-2 ring-sky-400/40'
                : isDark ? 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Διαχειριστές ({managers.length})</span>
          </button>

          <button
            onClick={() => { setActiveTab('relations'); setSearch(''); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'relations'
                ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20 ring-2 ring-sky-400/40'
                : isDark ? 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Σχέσεις Σπιτιών</span>
          </button>
        </div>
      </div>

      {/* ── FRAME 2: BOTTOM SCROLLABLE FRAME (DATA TABLES / CARDS) ── */}
      <div className="flex-1 overflow-y-auto pr-1 pb-20 min-h-0">
        <div className={`rounded-2xl border transition-colors shadow-sm overflow-hidden ${
          isDark ? 'glass-panel border-slate-800 bg-slate-900/60' : 'bg-white border-slate-200'
        }`}>
          {loading ? (
            <div className="p-16 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
              <RefreshCw className="w-8 h-8 animate-spin text-sky-500" />
              <p className="text-sm font-semibold">Φόρτωση δεδομένων...</p>
            </div>
          ) : activeTab === 'customers' ? (
            /* ── 1. CUSTOMERS TABLE ── */
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 text-xs uppercase shadow-sm">
                <tr className="border-b-2 border-slate-800">
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Όνομα Πελάτη</th>
                  <th className="px-4 py-3 font-semibold">Εθνικότητα</th>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">Τηλέφωνο</th>
                  <th className="px-4 py-3 font-semibold text-right">Ενέργειες</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40 text-xs">
                {filteredCustomers.map(c => (
                  <tr key={c.custom_id} className={`hover:bg-slate-800/30 transition-colors ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    <td className="px-4 py-3 font-mono text-slate-500">#{c.custom_id}</td>
                    <td className="px-4 py-3 font-bold text-white text-sm">{c.name}</td>
                    <td className="px-4 py-3">
                      {c.nationality ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 font-semibold">
                          {c.nationality.symbol && <span>{c.nationality.symbol}</span>}
                          <span>{c.nationality.nationality}</span>
                        </span>
                      ) : (
                        <span className="text-slate-500">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-400">{c.email || '-'}</td>
                    <td className="px-4 py-3 text-slate-400">{c.phone || '-'}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenCustomerModal(c)}
                        disabled={!canEdit}
                        title={canEdit ? undefined : READ_ONLY_HINT}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-auto shadow-sm active:scale-95"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Επεξεργασία</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredCustomers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">Δεν βρέθηκαν πελάτες</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : activeTab === 'platforms' ? (
            /* ── 2. PLATFORMS TABLE ── */
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 text-xs uppercase shadow-sm">
                <tr className="border-b-2 border-slate-800">
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Όνομα Πλατφόρμας</th>
                  <th className="px-4 py-3 font-semibold">Προμήθεια Διαχειριστή (%)</th>
                  <th className="px-4 py-3 font-semibold">Προμήθεια Πλατφόρμας (%)</th>
                  <th className="px-4 py-3 font-semibold">Φορολογήσιμη</th>
                  <th className="px-4 py-3 font-semibold text-right">Ενέργειες</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40 text-xs">
                {filteredPlatforms.map(p => (
                  <tr key={p.platform_id} className={`hover:bg-slate-800/30 transition-colors ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    <td className="px-4 py-3 font-mono text-slate-500">#{p.platform_id}</td>
                    <td className="px-4 py-3 font-bold text-white text-sm">{p.name}</td>
                    <td className="px-4 py-3 font-bold text-sky-400">{((p.commission ?? 0) * 100).toFixed(0)}%</td>
                    <td className="px-4 py-3 font-bold text-amber-400">{((p.plat_commission ?? 0) * 100).toFixed(0)}%</td>
                    <td className="px-4 py-3">
                      {p.tax_able ? (
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">Ναι</span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-800 text-slate-400">Όχι</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenPlatformModal(p)}
                        disabled={!canEdit}
                        title={canEdit ? undefined : READ_ONLY_HINT}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-auto shadow-sm active:scale-95"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Επεξεργασία</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredPlatforms.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">Δεν βρέθηκαν πλατφόρμες</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : activeTab === 'nationalities' ? (
            /* ── 3. NATIONALITIES TABLE (NEW) ── */
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 text-xs uppercase shadow-sm">
                <tr className="border-b-2 border-slate-800">
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Σύμβολο / Σημαία</th>
                  <th className="px-4 py-3 font-semibold">Όνομα Εθνικότητας</th>
                  <th className="px-4 py-3 font-semibold text-right">Ενέργειες</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40 text-xs">
                {filteredNationalities.map(n => (
                  <tr key={n.nationality_aid} className={`hover:bg-slate-800/30 transition-colors ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    <td className="px-4 py-3 font-mono text-slate-500">#{n.nationality_aid}</td>
                    <td className="px-4 py-3 font-bold text-base">
                      {n.symbol ? (
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 shadow-inner">
                          {n.symbol}
                        </span>
                      ) : (
                        <span className="text-slate-600">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-bold text-white text-sm">{n.nationality}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenNationalityModal(n)}
                        disabled={!canEdit}
                        title={canEdit ? undefined : READ_ONLY_HINT}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-auto shadow-sm active:scale-95"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Επεξεργασία</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredNationalities.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-slate-500">Δεν βρέθηκαν εθνικότητες</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : activeTab === 'houses' ? (
            /* ── 4. HOUSES & PERIODS TABLE ── */
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 text-xs uppercase shadow-sm">
                <tr className="border-b-2 border-slate-800">
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Όνομα Σπιτιού / Βίλας</th>
                  <th className="px-4 py-3 font-semibold">Ιδιοκτήτες (ποσοστό)</th>
                  <th className="px-4 py-3 font-semibold">Έναρξη Περιόδου (Start)</th>
                  <th className="px-4 py-3 font-semibold">Λήξη Περιόδου (End)</th>
                  <th className="px-4 py-3 font-semibold">Έτη Ισχύος</th>
                  <th className="px-4 py-3 font-semibold text-right">Ενέργειες</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40 text-xs">
                {filteredHouses.map(h => {
                  const houseP = housePeriods.find(p => p.f_house_aid === h.house_aid);
                  const startStr = houseP ? `${String(houseP.start_day).padStart(2, '0')}/${String(houseP.start_month).padStart(2, '0')}` : '15/05';
                  const endStr = houseP ? `${String(houseP.end_day).padStart(2, '0')}/${String(houseP.end_month).padStart(2, '0')}` : '20/10';
                  const yearsStr = houseP ? `${houseP.efective_startyear} - ${houseP.efective_endyear}` : '2000 - 2099';

                  return (
                    <tr key={h.house_aid} className={`hover:bg-slate-800/30 transition-colors ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                      <td className="px-4 py-3 font-mono text-slate-500">#{h.house_aid}</td>
                      <td className="px-4 py-3 font-bold text-white text-sm">{h.house_name}</td>
                      <td className="px-4 py-3">
                        <OwnerShares shares={ownersOfHouse(h.house_aid).map(x => ({ label: x.owner?.name?.trim() || 'Άγνωστος', part: x.part }))} formatPart={formatPart} emptyText="Χωρίς ιδιοκτήτη" />
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 font-bold">
                          <Calendar className="w-3.5 h-3.5" />
                          {startStr}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 font-bold">
                          <Calendar className="w-3.5 h-3.5" />
                          {endStr}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-400 font-mono">{yearsStr}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenHouseModal(h)}
                          disabled={!canEdit}
                          title={canEdit ? undefined : READ_ONLY_HINT}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-auto shadow-sm active:scale-95"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Επεξεργασία</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredHouses.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500">Δεν βρέθηκαν σπίτια</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : activeTab === 'owners' ? (
            /* ── 5. OWNERS TABLE ── */
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 text-xs uppercase shadow-sm">
                <tr className="border-b-2 border-slate-800">
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Όνομα Ιδιοκτήτη</th>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">Τηλέφωνο</th>
                  <th className="px-4 py-3 font-semibold">Σπίτια (ποσοστό)</th>
                  {canManageAccounts && <th className="px-4 py-3 font-semibold">Σύνδεση (login)</th>}
                  <th className="px-4 py-3 font-semibold text-right">Ενέργειες</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40 text-xs">
                {filteredOwners.map(o => (
                  <tr key={o.owner_aid} className={`hover:bg-slate-800/30 transition-colors ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    <td className="px-4 py-3 font-mono text-slate-500">#{o.owner_aid}</td>
                    <td className="px-4 py-3 font-bold text-white text-sm">{o.name}</td>
                    <td className="px-4 py-3 text-slate-400">{o.email || '-'}</td>
                    <td className="px-4 py-3 text-slate-400">{o.phone || '-'}</td>
                    <td className="px-4 py-3">
                      <OwnerShares shares={housesOfOwner(o.owner_aid)} formatPart={formatPart} emptyText="Χωρίς σπίτι" />
                    </td>
                    {canManageAccounts && (
                      <td className="px-4 py-3">
                        <AccountBadge account={accountOf('OWNER', o.owner_aid)} />
                      </td>
                    )}
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenOwnerModal(o)}
                        disabled={!canEdit}
                        title={canEdit ? undefined : READ_ONLY_HINT}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-auto shadow-sm active:scale-95"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Επεξεργασία</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredOwners.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500">Δεν βρέθηκαν ιδιοκτήτες</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : activeTab === 'managers' ? (
            /* ── 6. MANAGERS TABLE ── */
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 text-xs uppercase shadow-sm">
                <tr className="border-b-2 border-slate-800">
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Όνομα Διαχειριστή</th>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">Τηλέφωνο</th>
                  <th className="px-4 py-3 font-semibold">Εποπτεύει</th>
                  {canManageAccounts && <th className="px-4 py-3 font-semibold">Σύνδεση (login)</th>}
                  <th className="px-4 py-3 font-semibold text-right">Ενέργειες</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40 text-xs">
                {filteredManagers.map(m => {
                  const supervised = managerHouses
                    .filter(mh => Number(mh.f_manager_aid) === m.manager_aid)
                    .map(mh => houses.find(h => h.house_aid === Number(mh.f_house_aid)))
                    .filter((h): h is House => Boolean(h));
                  return (
                    <tr key={m.manager_aid} className={`hover:bg-slate-800/30 transition-colors ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                      <td className="px-4 py-3 font-mono text-slate-500">#{m.manager_aid}</td>
                      <td className="px-4 py-3 font-bold text-white text-sm">{m.name}</td>
                      <td className="px-4 py-3 text-slate-400">{m.email?.trim() || '-'}</td>
                      <td className="px-4 py-3 text-slate-400">{m.phone?.trim() || '-'}</td>
                      <td className="px-4 py-3">
                        {supervised.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {supervised.map(h => (
                              <span key={h.house_aid} className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 font-bold">
                                {h.house_name?.trim()}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-500">Κανένα σπίτι</span>
                        )}
                      </td>
                      {canManageAccounts && (
                        <td className="px-4 py-3">
                          <AccountBadge account={accountOf('MANAGER', m.manager_aid)} />
                        </td>
                      )}
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenManagerModal(m)}
                          disabled={!canEdit}
                          title={canEdit ? undefined : READ_ONLY_HINT}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-auto shadow-sm active:scale-95"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Επεξεργασία</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredManagers.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500">Δεν βρέθηκαν διαχειριστές</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            /* ── 7. HOUSE RELATIONS TABLE (house ⟷ owners with share ⟷ managers) ── */
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 text-xs uppercase shadow-sm">
                <tr className="border-b-2 border-slate-800">
                  <th className="px-4 py-3 font-semibold">Σπίτι / Βίλα</th>
                  <th className="px-4 py-3 font-semibold">Ιδιοκτήτες (ποσοστό)</th>
                  <th className="px-4 py-3 font-semibold">Διαχειριστής (εποπτεία)</th>
                  <th className="px-4 py-3 font-semibold text-right">Ενέργειες</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40 text-xs">
                {filteredRelationHouses.map(h => {
                  const houseOwnerList = ownersOfHouse(h.house_aid);
                  const houseManagerList = managersOfHouse(h.house_aid);
                  const total = houseOwnerList.reduce((s, x) => s + x.part, 0);
                  return (
                    <tr key={h.house_aid} className={`hover:bg-slate-800/30 transition-colors align-top ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                      <td className="px-4 py-3 font-bold text-white text-sm">
                        {h.house_name?.trim()}
                        <span className="ml-2 font-mono text-xs text-slate-500">#{h.house_aid}</span>
                      </td>
                      <td className="px-4 py-3">
                        {houseOwnerList.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {houseOwnerList.map((x, i) => (
                              <span key={i} className="px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 font-semibold">
                                {x.owner?.name?.trim() || 'Άγνωστος'} · {formatPart(x.part)}
                              </span>
                            ))}
                            {Math.abs(total - 100) > 0.005 && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 font-bold">
                                <AlertCircle className="w-3.5 h-3.5" />
                                Σύνολο {formatPart(total)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 font-bold">
                            <AlertCircle className="w-3.5 h-3.5" />
                            Χωρίς ιδιοκτήτη
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {houseManagerList.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {houseManagerList.map(m => (
                              <span key={m.manager_aid} className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-semibold">
                                {m.name?.trim()}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 font-bold">
                            <AlertCircle className="w-3.5 h-3.5" />
                            Χωρίς διαχειριστή
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenRelationsModal(h)}
                          disabled={!canEdit}
                          title={canEdit ? undefined : READ_ONLY_HINT}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-auto shadow-sm active:scale-95"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Επεξεργασία</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredRelationHouses.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-slate-500">Δεν βρέθηκαν σπίτια</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          MODALS SECTION (CREATE & EDIT)
      ══════════════════════════════════════════════════════════════════════ */}

      {/* ── 1. CUSTOMER MODAL ── */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-md rounded-2xl border p-6 space-y-4 shadow-2xl relative transition-colors ${
            isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-800/40 pb-3">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-extrabold">
                  {editingCustomer === 'NEW' ? 'Προσθήκη Νέου Πελάτη' : `Επεξεργασία Πελάτη #${editingCustomer.custom_id}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-400">Όνομα Πελάτη *</label>
                <input
                  type="text"
                  value={customerForm.name}
                  onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
                  placeholder="π.χ. John Doe"
                  className={`w-full p-2.5 rounded-xl border font-semibold ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-400">Email</label>
                <input
                  type="email"
                  value={customerForm.email}
                  onChange={(e) => setCustomerForm({ ...customerForm, email: e.target.value })}
                  placeholder="john@example.com"
                  className={`w-full p-2.5 rounded-xl border font-normal ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-400">Τηλέφωνο</label>
                <input
                  type="text"
                  value={customerForm.phone}
                  onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                  placeholder="+44 7123 456789"
                  className={`w-full p-2.5 rounded-xl border font-normal ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-400">Εθνικότητα</label>
                <div className="flex items-center gap-2">
                  <select
                    value={customerForm.f_nationallity_aid}
                    onChange={(e) => setCustomerForm({ ...customerForm, f_nationallity_aid: e.target.value })}
                    className={`w-full p-2.5 rounded-xl border font-semibold ${
                      isDark ? 'bg-slate-950 border-slate-800 text-sky-400' : 'bg-slate-50 border-slate-300 text-sky-600'
                    }`}
                  >
                    <option value="">Επιλέξτε Εθνικότητα...</option>
                    {nationalities.map(n => (
                      <option key={n.nationality_aid} value={n.nationality_aid}>
                        {n.symbol ? `${n.symbol} ` : ''}{n.nationality}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowQuickNationalityModal(true)}
                    className="p-2.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 font-bold transition-all flex items-center gap-1 cursor-pointer shrink-0"
                    title="Νέα Εθνικότητα"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingCustomer(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  Ακύρωση
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md disabled:opacity-50 flex items-center gap-1.5"
                >
                  {actionLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Αποθήκευση Πελάτη</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 2. PLATFORM MODAL ── */}
      {editingPlatform && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-md rounded-2xl border p-6 space-y-4 shadow-2xl relative transition-colors ${
            isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-800/40 pb-3">
              <div className="flex items-center gap-2">
                <Globe className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-extrabold">
                  {editingPlatform === 'NEW' ? 'Προσθήκη Νέας Πλατφόρμας' : `Επεξεργασία Πλατφόρμας #${editingPlatform.platform_id}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingPlatform(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePlatform} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-400">Όνομα Πλατφόρμας *</label>
                <input
                  type="text"
                  value={platformForm.name}
                  onChange={(e) => setPlatformForm({ ...platformForm, name: e.target.value })}
                  placeholder="π.χ. Airbnb, Booking.com"
                  className={`w-full p-2.5 rounded-xl border font-semibold ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-400">Προμήθεια Διαχειριστή (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={platformForm.commission}
                    onChange={(e) => setPlatformForm({ ...platformForm, commission: Number(e.target.value) })}
                    className={`w-full p-2.5 rounded-xl border font-bold text-sky-400 ${
                      isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                    }`}
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-400">Προμήθεια Πλατφόρμας (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={platformForm.plat_commission}
                    onChange={(e) => setPlatformForm({ ...platformForm, plat_commission: Number(e.target.value) })}
                    className={`w-full p-2.5 rounded-xl border font-bold text-amber-400 ${
                      isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                    }`}
                    required
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/60 flex items-center justify-between">
                <div>
                  <span className="font-bold block text-sm">Φορολογήσιμη Κράτηση</span>
                  <span className="text-slate-400 text-[11px]">Υπολογισμός φόρου εισοδήματος & περιβάλλοντος</span>
                </div>
                <input
                  type="checkbox"
                  checked={platformForm.tax_able}
                  onChange={(e) => setPlatformForm({ ...platformForm, tax_able: e.target.checked })}
                  className="w-5 h-5 rounded accent-emerald-500 cursor-pointer"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingPlatform(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  Ακύρωση
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md disabled:opacity-50 flex items-center gap-1.5"
                >
                  {actionLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Αποθήκευση Πλατφόρμας</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 3. NATIONALITY MODAL ── */}
      {editingNationality && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-md rounded-2xl border p-6 space-y-4 shadow-2xl relative transition-colors ${
            isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-800/40 pb-3">
              <div className="flex items-center gap-2">
                <Flag className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-extrabold">
                  {editingNationality === 'NEW' ? 'Προσθήκη Νέας Εθνικότητας' : `Επεξεργασία Εθνικότητας #${editingNationality.nationality_aid}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingNationality(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveNationality} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-400">Όνομα Εθνικότητας / Χώρας *</label>
                <input
                  type="text"
                  value={nationalityForm.nationality}
                  onChange={(e) => setNationalityForm({ ...nationalityForm, nationality: e.target.value })}
                  placeholder="π.χ. Greece, Germany, United Kingdom"
                  className={`w-full p-2.5 rounded-xl border font-semibold ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-400">Σύμβολο / Σημαία (Emoji)</label>
                <input
                  type="text"
                  value={nationalityForm.symbol}
                  onChange={(e) => setNationalityForm({ ...nationalityForm, symbol: e.target.value })}
                  placeholder="π.χ. 🇬🇷, 🇩🇪, 🇬🇧"
                  className={`w-full p-2.5 rounded-xl border font-bold text-base ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingNationality(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  Ακύρωση
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md disabled:opacity-50 flex items-center gap-1.5"
                >
                  {actionLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Αποθήκευση Εθνικότητας</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 4. HOUSE & PERIOD MODAL ── */}
      {editingHouse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-lg rounded-2xl border p-6 space-y-4 shadow-2xl relative transition-colors ${
            isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-800/40 pb-3">
              <div className="flex items-center gap-2">
                <HomeIcon className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-extrabold">
                  {editingHouse.house === 'NEW' ? 'Προσθήκη Νέου Σπιτιού & Περιόδου' : `Επεξεργασία Σπιτιού #${editingHouse.house.house_aid}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingHouse(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveHouse} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-400">Όνομα Σπιτιού / Βίλας *</label>
                <input
                  type="text"
                  value={houseForm.house_name}
                  onChange={(e) => setHouseForm({ ...houseForm, house_name: e.target.value })}
                  placeholder="π.χ. Villa Winston"
                  className={`w-full p-2.5 rounded-xl border font-bold text-sm ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </div>

              {/* Owners and their share (house_owners) */}
              {editingHouse.house === 'NEW' ? (
                <p className="p-3 rounded-xl border border-slate-800 bg-slate-950/70 text-slate-400">
                  Μετά την αποθήκευση θα ορίσεις τους ιδιοκτήτες και το ποσοστό του καθενός.
                </p>
              ) : (
                <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-indigo-300">Ιδιοκτήτες & ποσοστό ιδιοκτησίας</span>
                    {canManageAccounts && (
                      <button
                        type="button"
                        onClick={() => {
                          const house = editingHouse.house as House;
                          setEditingHouse(null);
                          handleOpenRelationsModal(house);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-xs font-bold cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Ορισμός</span>
                      </button>
                    )}
                  </div>
                  <OwnerShares
                    shares={ownersOfHouse(editingHouse.house.house_aid).map(x => ({ label: x.owner?.name?.trim() || 'Άγνωστος', part: x.part }))}
                    formatPart={formatPart}
                    emptyText="Χωρίς ιδιοκτήτη"
                  />
                </div>
              )}

              {/* Operating Period Settings (house_to_periods) */}
              <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-3">
                <div className="flex items-center gap-2 text-amber-400 font-bold">
                  <Calendar className="w-4 h-4" />
                  <span>Περίοδος Ενοικίασης (Rental Period)</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {/* Start Date */}
                  <div>
                    <label className="block font-semibold mb-1 text-slate-400">Έναρξη: Ημέρα / Μήνας</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={houseForm.start_day}
                        onChange={(e) => setHouseForm({ ...houseForm, start_day: Number(e.target.value) })}
                        className="p-2 rounded-lg border border-slate-700 bg-slate-900 text-center font-bold text-amber-400"
                        title="Ημέρα Έναρξης"
                        required
                      />
                      <select
                        value={houseForm.start_month}
                        onChange={(e) => setHouseForm({ ...houseForm, start_month: Number(e.target.value) })}
                        className="col-span-2 p-2 rounded-lg border border-slate-700 bg-slate-900 font-semibold text-white text-xs"
                      >
                        {MONTH_OPTIONS.map(m => (
                          <option key={`sm-${m.val}`} value={m.val}>{m.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* End Date */}
                  <div>
                    <label className="block font-semibold mb-1 text-slate-400">Λήξη: Ημέρα / Μήνας</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={houseForm.end_day}
                        onChange={(e) => setHouseForm({ ...houseForm, end_day: Number(e.target.value) })}
                        className="p-2 rounded-lg border border-slate-700 bg-slate-900 text-center font-bold text-amber-400"
                        title="Ημέρα Λήξης"
                        required
                      />
                      <select
                        value={houseForm.end_month}
                        onChange={(e) => setHouseForm({ ...houseForm, end_month: Number(e.target.value) })}
                        className="col-span-2 p-2 rounded-lg border border-slate-700 bg-slate-900 font-semibold text-white text-xs"
                      >
                        {MONTH_OPTIONS.map(m => (
                          <option key={`em-${m.val}`} value={m.val}>{m.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                  <div>
                    <label className="block font-semibold mb-1 text-slate-400">Από Έτος (Start Year)</label>
                    <input
                      type="number"
                      value={houseForm.efective_startyear}
                      onChange={(e) => setHouseForm({ ...houseForm, efective_startyear: Number(e.target.value) })}
                      className="w-full p-2 rounded-lg border border-slate-700 bg-slate-900 font-mono text-center font-bold text-slate-200"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-slate-400">Έως Έτος (End Year)</label>
                    <input
                      type="number"
                      value={houseForm.efective_endyear}
                      onChange={(e) => setHouseForm({ ...houseForm, efective_endyear: Number(e.target.value) })}
                      className="w-full p-2 rounded-lg border border-slate-700 bg-slate-900 font-mono text-center font-bold text-slate-200"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingHouse(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  Ακύρωση
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md disabled:opacity-50 flex items-center gap-1.5"
                >
                  {actionLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Αποθήκευση Σπιτιού & Περιόδου</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 5. OWNER MODAL ── */}
      {editingOwner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-md rounded-2xl border p-6 space-y-4 shadow-2xl relative transition-colors ${
            isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-800/40 pb-3">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-extrabold">
                  {editingOwner === 'NEW' ? 'Προσθήκη Νέου Ιδιοκτήτη' : `Επεξεργασία Ιδιοκτήτη #${editingOwner.owner_aid}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingOwner(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveOwner} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-400">Όνομα Ιδιοκτήτη *</label>
                <input
                  type="text"
                  value={ownerForm.name}
                  onChange={(e) => setOwnerForm({ ...ownerForm, name: e.target.value })}
                  placeholder="π.χ. Winston George"
                  className={`w-full p-2.5 rounded-xl border font-semibold ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-400">Email</label>
                <input
                  type="email"
                  value={ownerForm.email}
                  onChange={(e) => setOwnerForm({ ...ownerForm, email: e.target.value })}
                  placeholder="owner@example.com"
                  className={`w-full p-2.5 rounded-xl border font-normal ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-400">Τηλέφωνο</label>
                <input
                  type="text"
                  value={ownerForm.phone}
                  onChange={(e) => setOwnerForm({ ...ownerForm, phone: e.target.value })}
                  placeholder="+30 6912345678"
                  className={`w-full p-2.5 rounded-xl border font-normal ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              {canManageAccounts && (
                <AccountFields
                  isDark={isDark}
                  existing={editingOwner && editingOwner !== 'NEW' ? accountOf('OWNER', editingOwner.owner_aid) : undefined}
                  form={accountForm}
                  onChange={setAccountForm}
                  onDelete={() => editingOwner && editingOwner !== 'NEW' && handleDeleteAccount('OWNER', editingOwner.owner_aid)}
                  busy={actionLoading}
                />
              )}

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingOwner(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  Ακύρωση
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md disabled:opacity-50 flex items-center gap-1.5"
                >
                  {actionLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Αποθήκευση Ιδιοκτήτη</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 6. MANAGER MODAL ── */}
      {editingManager && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-md rounded-2xl border p-6 space-y-4 shadow-2xl relative transition-colors ${
            isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-800/40 pb-3">
              <div className="flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-extrabold">
                  {editingManager === 'NEW' ? 'Προσθήκη Νέου Διαχειριστή' : `Επεξεργασία Διαχειριστή #${editingManager.manager_aid}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingManager(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManager} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-400">Όνομα Διαχειριστή *</label>
                <input
                  type="text"
                  value={managerForm.name}
                  onChange={(e) => setManagerForm({ ...managerForm, name: e.target.value })}
                  placeholder="π.χ. Alex"
                  className={`w-full p-2.5 rounded-xl border font-semibold ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-400">Email</label>
                <input
                  type="email"
                  value={managerForm.email}
                  onChange={(e) => setManagerForm({ ...managerForm, email: e.target.value })}
                  placeholder="manager@example.com"
                  className={`w-full p-2.5 rounded-xl border font-normal ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-400">Τηλέφωνο</label>
                <input
                  type="text"
                  value={managerForm.phone}
                  onChange={(e) => setManagerForm({ ...managerForm, phone: e.target.value })}
                  placeholder="+30 6912345678"
                  className={`w-full p-2.5 rounded-xl border font-normal ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              {canManageAccounts ? (
                <AccountFields
                  isDark={isDark}
                  existing={editingManager && editingManager !== 'NEW' ? accountOf('MANAGER', editingManager.manager_aid) : undefined}
                  form={accountForm}
                  onChange={setAccountForm}
                  onDelete={() => editingManager && editingManager !== 'NEW' && handleDeleteAccount('MANAGER', editingManager.manager_aid)}
                  busy={actionLoading}
                  canSetAdmin={isAdmin}
                />
              ) : (
                <p className="text-[11px] text-slate-500">
                  Τα σπίτια που εποπτεύει ορίζονται από το tab «Σχέσεις Σπιτιών».
                </p>
              )}

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
                {editingManager !== 'NEW' && canEdit && (
                  <button
                    type="button"
                    onClick={handleDeleteManager}
                    disabled={actionLoading}
                    className="mr-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-red-400 hover:bg-red-500/10 border border-red-500/30 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Διαγραφή Διαχειριστή</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingManager(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  Ακύρωση
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md disabled:opacity-50 flex items-center gap-1.5"
                >
                  {actionLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Αποθήκευση Διαχειριστή</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 7. HOUSE RELATIONS MODAL (owners with share + managers) ── */}
      {/* Hidden (not closed) while a new owner is being created from it, so nothing typed here is lost */}
      {editingRelations && !editingOwner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border p-6 space-y-4 shadow-2xl relative transition-colors ${
            isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-800/40 pb-3">
              <div className="flex items-center gap-2">
                <Link2 className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-extrabold">Σχέσεις: {editingRelations.house_name?.trim()}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingRelations(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRelations} className="space-y-4 text-xs">
              {/* Owners with their share */}
              <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-indigo-300 font-bold">
                    <UserCheck className="w-4 h-4" />
                    <span>Ιδιοκτήτες & ποσοστό ιδιοκτησίας</span>
                  </div>
                  <span className={`px-2.5 py-1 rounded-lg font-bold border ${
                    relationsForm.owners.length === 0
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                      : Math.abs(relationsTotal - 100) < 0.005
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : 'bg-red-500/10 border-red-500/30 text-red-400'
                  }`}>
                    {relationsForm.owners.length === 0 ? 'Χωρίς ιδιοκτήτη' : `Σύνολο ${formatPart(Math.round(relationsTotal * 100) / 100)}`}
                  </span>
                </div>

                {relationsForm.owners.map((row, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <select
                      value={row.ownerId}
                      onChange={(e) => updateRelationOwner(index, { ownerId: e.target.value })}
                      className={`flex-1 min-w-0 p-2 rounded-lg border font-semibold ${
                        isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                      required
                    >
                      <option value="">Επιλέξτε ιδιοκτήτη...</option>
                      {owners.map(o => {
                        const usedElsewhere = relationsForm.owners.some((r, i) => i !== index && r.ownerId === String(o.owner_aid));
                        return (
                          <option key={o.owner_aid} value={o.owner_aid} disabled={usedElsewhere}>
                            {o.name?.trim()}
                          </option>
                        );
                      })}
                    </select>
                    <div className="relative w-28 shrink-0">
                      <input
                        type="number"
                        min="0.01"
                        max="100"
                        step="0.01"
                        value={row.part}
                        onChange={(e) => updateRelationOwner(index, { part: e.target.value })}
                        className="w-full p-2 pr-7 rounded-lg border border-slate-700 bg-slate-900 text-right font-bold text-amber-400"
                        title="Ποσοστό ιδιοκτησίας (%)"
                        required
                      />
                      <span className="absolute right-2.5 top-2 font-bold text-slate-500">%</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeRelationOwner(index)}
                      className="p-2 rounded-lg text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/30 cursor-pointer shrink-0"
                      title="Αφαίρεση ιδιοκτήτη"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={addRelationOwner}
                    disabled={relationsForm.owners.length >= owners.length}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Προσθήκη ιδιοκτήτη</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenOwnerModal()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Νέος ιδιοκτήτης</span>
                  </button>
                  {relationsForm.owners.length > 1 && (
                    <button
                      type="button"
                      onClick={splitRelationOwnersEqually}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                    >
                      Ίσα μερίδια
                    </button>
                  )}
                </div>

                {relationsForm.owners.length > 0 && Math.abs(relationsTotal - 100) >= 0.005 && (
                  <p className="text-red-400 font-semibold">Τα ποσοστά πρέπει να αθροίζουν ακριβώς 100%.</p>
                )}
              </div>

              {/* Managers that supervise the house */}
              <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-3">
                <div className="flex items-center gap-2 text-emerald-400 font-bold">
                  <Briefcase className="w-4 h-4" />
                  <span>Διαχειριστές που εποπτεύουν το σπίτι</span>
                </div>

                {managers.length === 0 ? (
                  <p className="text-slate-500">Δεν υπάρχουν διαχειριστές. Πρόσθεσέ τους πρώτα από το tab «Διαχειριστές».</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {managers.map(m => (
                      <label
                        key={m.manager_aid}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                          relationsForm.managerIds.includes(m.manager_aid)
                            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                            : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={relationsForm.managerIds.includes(m.manager_aid)}
                          onChange={() => toggleRelationManager(m.manager_aid)}
                          className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                        />
                        <span className="font-bold">{m.name?.trim()}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRelations(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  Ακύρωση
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !relationsOwnersValid}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  {actionLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Αποθήκευση Σχέσεων</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── QUICK NATIONALITY MODAL (FROM CUSTOMER FORM) ── */}
      {showQuickNationalityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md animate-fade-in">
          <div className={`w-full max-w-sm rounded-2xl border p-6 space-y-4 shadow-2xl relative transition-colors ${
            isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-800/40 pb-3">
              <div className="flex items-center gap-2">
                <Flag className="w-5 h-5 text-indigo-400" />
                <h3 className="text-base font-extrabold">Νέα Εθνικότητα</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickNationalityModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-400">Όνομα Εθνικότητας *</label>
                <input
                  type="text"
                  value={quickNationalityName}
                  onChange={(e) => setQuickNationalityName(e.target.value)}
                  placeholder="π.χ. Australia"
                  className={`w-full p-2.5 rounded-xl border font-semibold ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-400">Σύμβολο / Σημαία (Emoji)</label>
                <input
                  type="text"
                  value={quickNationalitySymbol}
                  onChange={(e) => setQuickNationalitySymbol(e.target.value)}
                  placeholder="π.χ. 🇦🇺"
                  className={`w-full p-2.5 rounded-xl border font-bold text-base ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickNationalityModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  Ακύρωση
                </button>
                <button
                  type="button"
                  onClick={handleSaveQuickNationality}
                  disabled={actionLoading || !quickNationalityName.trim()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md disabled:opacity-50 flex items-center gap-1.5"
                >
                  {actionLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Προσθήκη</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
