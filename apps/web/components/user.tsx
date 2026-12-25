"use client";
import type { User } from "@pehla/shared";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { api } from "@/lib/api";
type Ctx = { user: User | null | undefined; setUser: (u: User | null) => void; phoneLogin: boolean };
const C = createContext<Ctx>({ user: undefined, setUser: () => {}, phoneLogin: true });
export function UserProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined), [phoneLogin, setPhoneLogin] = useState(true);
  useEffect(() => { api.me().then((r) => { setUser(r.user); setPhoneLogin(r.phoneLogin); }, () => setUser(null)); }, []);
  return <C value={{ user, setUser, phoneLogin }}>{children}</C>;
}
export const useUser = () => useContext(C);
/** Sends signed-out people to sign in, then back here. */
export function useRequireUser() {
  const { user } = useUser(), router = useRouter(), path = usePathname();
  useEffect(() => { if (user === null) router.replace(`/login?next=${encodeURIComponent(path)}`); }, [user, router, path]);
  return user;
}
