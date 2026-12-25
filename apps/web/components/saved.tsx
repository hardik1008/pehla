"use client";
import { api } from "@pehla/web-ui/api";
import { useUser } from "@pehla/web-ui/user";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
const C = createContext<{ saved: Set<string>; save: (slug: string) => Promise<void> }>({ saved: new Set(), save: async () => {} });
export const useSaved = () => useContext(C);
export function SavedProvider({ children }: { children: React.ReactNode }) {
  const { user, who } = useUser(), router = useRouter(), path = usePathname(), [saved, setSaved] = useState(new Set<string>());
  useEffect(() => { if (user) api.backed().then((b) => setSaved(new Set(b.saved.map((s) => s.brand.slug))), () => {}); else setSaved(new Set()); }, [user?.id]);
  const save = useCallback(async (slug: string) => {
    if (!(await who())) return router.push(`/login?next=${encodeURIComponent(path)}`);
    const on = !saved.has(slug), flip = (to: boolean) => setSaved((s) => { const n = new Set(s); if (to) n.add(slug); else n.delete(slug); return n; });
    flip(on); await api.save(slug, on).catch(() => flip(!on));
  }, [who, saved, path, router]);
  return <C value={{ saved, save }}>{children}</C>;
}
