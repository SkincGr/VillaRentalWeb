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
  /** The system admin: a manager who sees and does everything */
  admin?: boolean;
}

interface AuthContextType {
  user: UserSession | null;
  role: UserRole | null;
  managerId: number | null;
  ownerId: number | null;
  isAdmin: boolean;
  selectedHouseId: number | 'ALL';
  setSelectedHouseId: (houseId: number | 'ALL') => void;
  assignedHouseIds: number[];
  /** The house the financial analyses are about: the selected one, else the first of yours (never "all"). */
  financeHouseId: number | null;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  initialized: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// An empty assignedHouseIds list means "no restriction" across the app, so a user without any
// house gets an id that matches nothing (and never somebody else's house).
const NO_HOUSES = [-1];

// What /api/auth/login and /api/auth/me answer for a valid session
interface SessionResponse {
  role: UserRole;
  ownerId?: number;
  managerId?: number;
  admin?: boolean;
  email: string;
  name?: string;
}

function toUserSession(data: SessionResponse): UserSession {
  const isManager = data.role === 'MANAGER';
  const id = (isManager ? data.managerId : data.ownerId) as number;
  return {
    id: `${isManager ? 'mgr' : 'own'}_${id}`,
    name: data.name || (isManager ? 'Διαχειριστής' : 'Ιδιοκτήτης'),
    email: data.email,
    role: data.role,
    admin: isManager && data.admin === true,
    ...(isManager ? { managerId: id } : { ownerId: id })
  };
}

/** Ids of the houses this user may see; never empty (empty would mean "all houses"). */
async function fetchAssignedHouseIds(session: UserSession): Promise<number[]> {
  try {
    const id = session.role === 'MANAGER' ? session.managerId : session.ownerId;
    if (!id) return NO_HOUSES;
    const res = await fetch(`/api/profile?role=${session.role}&id=${id}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Profile request failed (${res.status})`);
    const { houseIds } = (await res.json()) as { houseIds: number[] };
    return houseIds.length > 0 ? [...houseIds].sort((a, b) => a - b) : NO_HOUSES;
  } catch (err) {
    console.error('Error loading assigned houses:', err);
    return NO_HOUSES;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(null);
  const [selectedHouseId, setSelectedHouseId] = useState<number | 'ALL'>('ALL');
  const [assignedHouseIds, setAssignedHouseIds] = useState<number[]>([]);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [initialized, setInitialized] = useState(false);
  const router = useRouter();

  // Load saved theme and restore the session on client mount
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

      // Leftovers of the old client-side login
      localStorage.removeItem('vr_session');
      sessionStorage.removeItem('vr_user_session');
      document.cookie = 'vr_user_session=; path=/; max-age=0';
      document.cookie = 'vr_session=; path=/; max-age=0';
    } catch (e) {
      console.error('AuthProvider initialization error:', e);
    }

    // The session lives in an HttpOnly cookie signed by the server; ask the server who it is.
    let cancelled = false;
    (async () => {
      try {
        // A server/network error (e.g. the database is briefly unreachable) is not a logout: retry a few times
        let res = await fetch('/api/auth/me', { cache: 'no-store' });
        for (let attempt = 0; attempt < 3 && res.status >= 500 && !cancelled; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 1500));
          res = await fetch('/api/auth/me', { cache: 'no-store' });
        }
        if (res.ok) {
          const session = toUserSession(await res.json());
          const houseIds = await fetchAssignedHouseIds(session);
          if (!cancelled) {
            setAssignedHouseIds(houseIds);
            setUser(session);
          }
        }
      } catch (e) {
        console.error('Error restoring session:', e);
      } finally {
        if (!cancelled) setInitialized(true);
      }
    })();
    return () => {
      cancelled = true;
    };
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

  // The server checks the password and answers with the signed session cookie
  async function login(emailInput: string, passwordInput: string): Promise<{ success: boolean; error?: string }> {
    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanPassword = passwordInput.trim();

    if (!cleanEmail || !cleanPassword) {
      return { success: false, error: 'Παρακαλώ συμπληρώστε email και κωδικό πρόσβασης' };
    }

    let response: Response;
    try {
      response = await fetch('/api/auth/login', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password: cleanPassword })
      });
    } catch {
      return { success: false, error: 'Σφάλμα σύνδεσης. Παρακαλώ δοκιμάστε ξανά.' };
    }

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      return { success: false, error: data?.error || 'Σφάλμα σύνδεσης. Παρακαλώ δοκιμάστε ξανά.' };
    }

    const session = toUserSession(await response.json());
    const houseIds = await fetchAssignedHouseIds(session);
    setAssignedHouseIds(houseIds);
    setUser(session);
    return { success: true };
  }

  function logout() {
    setUser(null);
    setSelectedHouseId('ALL');
    setAssignedHouseIds([]);
    // Only the server can remove the HttpOnly cookie; go to the login page once it has
    fetch('/api/auth/logout', { method: 'POST' })
      .catch(err => console.error('Logout error:', err))
      .finally(() => router.replace('/login'));
  }

  const financeHouseId =
    typeof selectedHouseId === 'number' && assignedHouseIds.includes(selectedHouseId)
      ? selectedHouseId
      : (assignedHouseIds.find(id => id > 0) ?? null);

  return (
    <AuthContext.Provider
      value={{
        user,
        role: user?.role || null,
        managerId: user?.managerId || null,
        ownerId: user?.ownerId || null,
        isAdmin: user?.admin === true,
        selectedHouseId,
        setSelectedHouseId,
        assignedHouseIds,
        financeHouseId,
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
