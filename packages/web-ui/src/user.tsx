"use client";
import type { User } from "@pehla/shared";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "./api";
type Ctx = { user: User | null | undefined; setUser: (u: User | null) => void; phoneLogin: boolean; /** Who is signed in, waiting for the answer if the page has only just opened. */ who: () => Promise<User | null> };
const C = createContext<Ctx>({ user: undefined, setUser: () => {}, phoneLogin: true, who: async () => null });
export function UserProvider({ children }: { children: React.ReactNode }) {
  const now = useRef<Promise<User | null>>(undefined), [user, set] = useState<User | null | undefined>(undefined), [phoneLogin, setPhoneLogin] = useState(true);
  const setUser = useCallback((u: User | null) => { now.current = Promise.resolve(u); set(u); }, []), who = useCallback(() => now.current ?? Promise.resolve(null), []);
  useEffect(() => { const first = api.me().then((r) => { setPhoneLogin(r.phoneLogin); return r.user; }, () => null); now.current = first; first.then((u) => { if (now.current === first) set(u); }); }, []);
  return <C value={{ user, setUser, phoneLogin, who }}>{children}</C>;
}
export const useUser = () => useContext(C);
/** Sends signed-out people to sign in, then back here. */
export function useRequireUser() {
  const { user } = useUser(), router = useRouter(), path = usePathname();
  useEffect(() => { if (user === null) router.replace(`/login?next=${encodeURIComponent(path)}`); }, [user, router, path]);
  return user;
}
