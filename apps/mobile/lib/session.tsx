import type { User } from "@pehla/shared";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { forgetDevice, pushState } from "./push";
import { api, loadToken, saveToken } from "./api";
type Ctx = { user: User | null | undefined; phoneLogin: boolean; setUser: (u: User) => void; /** Who is signed in, waiting for the answer if the app has only just opened. */ who: () => Promise<User | null>; signIn: (u: User, token: string) => Promise<void>; signOut: () => Promise<void> };
const C = createContext<Ctx>(null!);
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const now = useRef<Promise<User | null>>(undefined), [user, set] = useState<User | null>(), [phoneLogin, setPhoneLogin] = useState(true);
  const setUser = (u: User | null) => { now.current = Promise.resolve(u); set(u); }, who = () => now.current ?? Promise.resolve(null);
  useEffect(() => { const first = loadToken().then(() => api.me()).then((r) => { setPhoneLogin(r.phoneLogin); return r.user; }, () => null); now.current = first; first.then((u) => { if (now.current === first) set(u); }); }, []);
  useEffect(() => { if (user) pushState().catch(() => {}); }, [user]);
  return <C value={{ user, phoneLogin, setUser, who,
    signIn: async (u, t) => { await saveToken(t); setUser(u); },
    signOut: async () => { await forgetDevice(); await api.logout().catch(() => {}); await saveToken(null); setUser(null); },
  }}>{children}</C>;
}
export const useSession = () => useContext(C);
