import type { User } from "@pehla/shared";
import { createContext, useContext, useEffect, useState } from "react";
import { api, loadToken, saveToken } from "./api";
type Ctx = { user: User | null | undefined; signIn: (u: User, token: string) => Promise<void>; signOut: () => Promise<void> };
const C = createContext<Ctx>(null!);
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>();
  useEffect(() => { loadToken().then((t) => (t ? api.me().then((r) => r.user) : null)).then(setUser, () => setUser(null)); }, []);
  return <C value={{ user,
    signIn: async (u, t) => { await saveToken(t); setUser(u); },
    signOut: async () => { await api.logout().catch(() => {}); await saveToken(null); setUser(null); },
  }}>{children}</C>;
}
export const useSession = () => useContext(C);
