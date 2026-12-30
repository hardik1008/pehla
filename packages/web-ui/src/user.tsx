"use client";
import type { User } from "@cashvapas/shared";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "./api";
type Ctx = { user: User | null | undefined; setUser: (u: User | null) => void; phoneLogin: boolean; /** Who is signed in, waiting for the answer if the page has only just opened. Fails if the server can't be reached: that isn't the same as signed out. */ who: () => Promise<User | null> };
let entering: Promise<User | null> | undefined;
/** Development only. Shared, so a page that asks twice signs in once. If it fails, people can still sign in themselves. */
const autoLogin = () => entering ??= api.autoLogin().then((r) => r.user, () => null).finally(() => { entering = undefined; });
const C = createContext<Ctx>({ user: undefined, setUser: () => {}, phoneLogin: true, who: async () => null });
export function UserProvider({ children }: { children: React.ReactNode }) {
  const now = useRef<Promise<User | null>>(undefined), [user, set] = useState<User | null | undefined>(undefined), [phoneLogin, setPhoneLogin] = useState(true);
  const setUser = useCallback((u: User | null) => { now.current = Promise.resolve(u); set(u); }, []), alive = useRef(true);
  const ask = useCallback(() => {
    const p = api.me().then((r) => { setPhoneLogin(r.phoneLogin); return r.user ?? (r.autoLogin ? autoLogin() : null); });
    now.current = p;
    p.then((u) => { if (now.current === p) set(u); }, () => { if (now.current !== p) return; now.current = undefined; setTimeout(() => { if (alive.current && !now.current) ask(); }, 3000); });
    return p;
  }, []), who = useCallback(() => now.current ?? ask(), [ask]);
  useEffect(() => { alive.current = true; ask(); return () => { alive.current = false; }; }, [ask]);
  return <C value={{ user, setUser, phoneLogin, who }}>{children}</C>;
}
export const useUser = () => useContext(C);
/** Sends signed-out people to sign in, then back here. */
export function useRequireUser() {
  const { user } = useUser(), router = useRouter(), path = usePathname();
  useEffect(() => { if (user === null) router.replace(`/login?next=${encodeURIComponent(path)}`); }, [user, router, path]);
  return user;
}
