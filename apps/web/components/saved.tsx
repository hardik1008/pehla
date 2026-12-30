"use client";
import { lastWins } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useUser } from "@cashvapas/web-ui/user";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
const C = createContext<{ saved: Set<string>; save: (slug: string) => Promise<void> }>({ saved: new Set(), save: async () => {} });
export const useSaved = () => useContext(C);
export function SavedProvider({ children }: { children: React.ReactNode }) {
  const { user, who } = useUser(), router = useRouter(), path = usePathname(), [saved, setSaved] = useState(new Set<string>());
  const now = useRef(saved); now.current = saved;
  const put = useCallback((slug: string, on: boolean) => { const n = new Set(now.current); if (on) n.add(slug); else n.delete(slug); now.current = n; setSaved(n); }, []), send = useMemo(() => lastWins(api.save, put), [put]);
  useEffect(() => { if (user) api.backed().then((b) => setSaved(new Set(b.saved.map((s) => s.brand.slug))), () => {}); else setSaved(new Set()); }, [user?.id]);
  const save = useCallback(async (slug: string) => {
    const me = await who().catch(() => undefined);
    if (me === undefined) return; // can't reach the server, so nothing changes
    if (!me) return router.push(`/login?next=${encodeURIComponent(path)}`);
    const on = !now.current.has(slug);
    put(slug, on); await send(slug, on);
  }, [who, path, router, put, send]);
  return <C value={{ saved, save }}>{children}</C>;
}
