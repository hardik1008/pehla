import type { User } from "@pehla/shared";
import { createContext, useContext, useEffect, useState } from "react";
import { forgetDevice, pushState } from "./push";
import { api, loadToken, saveToken } from "./api";
type Ctx = { user: User | null | undefined; phoneLogin: boolean; setUser: (u: User) => void; signIn: (u: User, token: string) => Promise<void>; signOut: () => Promise<void> };
const C = createContext<Ctx>(null!);
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(), [phoneLogin, setPhoneLogin] = useState(true);
  useEffect(() => { loadToken().then(() => api.me()).then((r) => { setUser(r.user); setPhoneLogin(r.phoneLogin); }, () => setUser(null)); }, []);
  useEffect(() => { if (user) pushState().catch(() => {}); }, [user]);
  return <C value={{ user, phoneLogin, setUser,
    signIn: async (u, t) => { await saveToken(t); setUser(u); },
    signOut: async () => { await forgetDevice(); await api.logout().catch(() => {}); await saveToken(null); setUser(null); },
  }}>{children}</C>;
}
export const useSession = () => useContext(C);
