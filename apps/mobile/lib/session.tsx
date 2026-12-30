import type { User } from "@cashvapas/shared";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { forgetDevice, pushState } from "./push";
import { api, loadToken, saveToken } from "./api";
type Ctx = { user: User | null | undefined; phoneLogin: boolean; setUser: (u: User) => void; /** Who is signed in, waiting for the answer if the app has only just opened. Fails if the server can't be reached: that isn't the same as signed out. */ who: () => Promise<User | null>; signIn: (u: User, token: string) => Promise<void>; signOut: () => Promise<void> };
const C = createContext<Ctx>(null!);
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const now = useRef<Promise<User | null>>(undefined), [user, set] = useState<User | null>(), [phoneLogin, setPhoneLogin] = useState(true);
  const setUser = (u: User | null) => { now.current = Promise.resolve(u); set(u); };
  const ask = () => {
    const p = loadToken().then(() => api.me()).then((r) => { setPhoneLogin(r.phoneLogin); return r.user; });
    now.current = p;
    p.then((u) => { if (now.current === p) set(u); }, () => { if (now.current !== p) return; now.current = undefined; setTimeout(() => { if (!now.current) ask(); }, 3000); });
    return p;
  }, who = () => now.current ?? ask();
  useEffect(() => { ask(); }, []);
  useEffect(() => { if (user) pushState().catch(() => {}); }, [user]);
  return <C value={{ user, phoneLogin, setUser, who,
    signIn: async (u, t) => { await saveToken(t); setUser(u); },
    signOut: async () => { await forgetDevice(); await api.logout().catch(() => {}); await saveToken(null); setUser(null); },
  }}>{children}</C>;
}
export const useSession = () => useContext(C);
