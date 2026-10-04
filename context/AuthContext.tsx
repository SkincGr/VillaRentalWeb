'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export type UserRole = 'MANAGER' | 'OWNER';

export interface UserSession {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  managerId?: number;
  ownerId?: number;
}

interface AuthContextType {
  user: UserSession | null;
  role: UserRole | null;
  managerId: number | null;
  ownerId: number | null;
  selectedHouseId: number | 'ALL';
  setSelectedHouseId: (houseId: number | 'ALL') => void;
  assignedHouseIds: number[];
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  initialized: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const USER_SESSION_KEY = 'vr_user_session';
const USER_SESSION_COOKIE = 'vr_user_session';

async function fetchProfile(
  role: UserRole,
  id: number
): Promise<{ profile: { name?: string } | null; houseIds: number[] }> {
  const res = await fetch(`/api/profile?role=${role}&id=${id}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Profile request failed (${res.status})`);
  return res.json();
}

// EXCLUSIVE REGISTERED ACCOUNTS FOR USER LOGIN
const REGISTERED_ACCOUNTS = [
  {
    email: 'winston@gmail.com',
    passwords: ['winston2026!'],
    role: 'OWNER' as UserRole,
    ownerId: 1,
    name: 'Κωνσταντίνος Σκινδήλιας (Ιδιοκτήτης)'
  },
  {
    email: 'alex@gmail.com',
    passwords: ['Alex2026!'],
    role: 'MANAGER' as UserRole,
    managerId: 1,
    name: 'Alex (Διαχειριστής)'
  }
];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(null);
  const [selectedHouseId, setSelectedHouseId] = useState<number | 'ALL'>('ALL');
  const [assignedHouseIds, setAssignedHouseIds] = useState<number[]>([]);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [initialized, setInitialized] = useState(false);
  const router = useRouter();

  // Load saved session & theme on client mount
  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      const savedTheme = localStorage.getItem('vr_theme') as 'dark' | 'light' | null;
      if (savedTheme) {
        setTheme(savedTheme);
        if (savedTheme === 'dark') {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
      }

      // Remove the old persistent login. User authentication now lasts only for
      // the current browser tab/session and cannot silently survive a new visit.
      localStorage.removeItem('vr_session');
      const savedUser = sessionStorage.getItem(USER_SESSION_KEY);
      if (savedUser) {
        const parsed = JSON.parse(savedUser) as UserSession;
        const isRegisteredUser = REGISTERED_ACCOUNTS.some(account =>
          account.email.toLowerCase() === parsed?.email?.toLowerCase() &&
          account.role === parsed?.role
        );

        if (parsed && parsed.role && isRegisteredUser) {
          setUser(parsed);
          loadAssignedHouses(parsed);
        } else {
          sessionStorage.removeItem(USER_SESSION_KEY);
          document.cookie = `${USER_SESSION_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
        }
      } else {
        document.cookie = `${USER_SESSION_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
      }
    } catch (e) {
      console.error('AuthProvider initialization error:', e);
    } finally {
      setInitialized(true);
    }
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    if (typeof window !== 'undefined') {
      localStorage.setItem('vr_theme', newTheme);
      if (newTheme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
  };

  async function loadAssignedHouses(session: UserSession) {
    try {
      const id = session.role === 'MANAGER' ? session.managerId : session.ownerId;
      if (id) {
        const { houseIds } = await fetchProfile(session.role, id);
        setAssignedHouseIds(houseIds.length > 0 ? houseIds : [1]);
      }
    } catch (err) {
      console.error('Error loading assigned houses:', err);
      setAssignedHouseIds([1]);
    }
  }

  // Layer 2: User Login (Strict Password Match)
  async function login(emailInput: string, passwordInput: string): Promise<{ success: boolean; error?: string }> {
    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanPassword = passwordInput.trim();

    if (!cleanEmail || !cleanPassword) {
      return { success: false, error: 'Παρακαλώ συμπληρώστε email και κωδικό πρόσβασης' };
    }

    const account = REGISTERED_ACCOUNTS.find(a => a.email.toLowerCase() === cleanEmail);
    if (!account) {
      return { success: false, error: 'Δεν βρέθηκε εγγεγραμμένος λογαριασμός με αυτό το email' };
    }

    const isValidPass = account.passwords.some(p => p === cleanPassword);
    if (!isValidPass) {
      return { success: false, error: 'Λανθασμένος κωδικός πρόσβασης' };
    }

    // The API middleware requires the session cookie, so set it before loading the profile.
    if (typeof window !== 'undefined') {
      document.cookie = `${USER_SESSION_COOKIE}=active; path=/; SameSite=Strict`;
      document.cookie = "vr_session=; path=/; max-age=0; SameSite=Lax";
    }

    const profileId = account.role === 'MANAGER' ? (account.managerId || 1) : (account.ownerId || 1);
    let profileName: string | undefined;
    try {
      const { profile } = await fetchProfile(account.role, profileId);
      profileName = profile?.name;
    } catch (err) {
      console.error('Error loading profile:', err);
    }

    const sessionUser: UserSession = account.role === 'MANAGER'
      ? {
          id: `mgr_${profileId}`,
          name: profileName || account.name,
          email: account.email,
          role: 'MANAGER',
          managerId: profileId
        }
      : {
          id: `own_${profileId}`,
          name: profileName || account.name,
          email: account.email,
          role: 'OWNER',
          ownerId: profileId
        };

    setUser(sessionUser);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(USER_SESSION_KEY, JSON.stringify(sessionUser));
    }
    await loadAssignedHouses(sessionUser);
    return { success: true };
  }

  function logout() {
    setUser(null);
    setSelectedHouseId('ALL');
    setAssignedHouseIds([]);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('vr_session');
      sessionStorage.removeItem(USER_SESSION_KEY);
      document.cookie = `${USER_SESSION_COOKIE}=; path=/; max-age=0; SameSite=Strict`;
      document.cookie = "vr_session=; path=/; max-age=0; SameSite=Lax";
    }
    router.replace('/login');
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        role: user?.role || null,
        managerId: user?.managerId || null,
        ownerId: user?.ownerId || null,
        selectedHouseId,
        setSelectedHouseId,
        assignedHouseIds,
        theme,
        toggleTheme,
        initialized,
        login,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
