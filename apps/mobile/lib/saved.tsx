import { router } from "expo-router";
import { lastWins } from "@cashvapas/shared";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Pressable } from "react-native";
import Svg, { Path } from "react-native-svg";
import { api } from "./api";
import { useSession } from "./session";
import { color, tap } from "./ui";
type Ctx = { saved: ReadonlySet<string>; save: (slug: string) => void };
const C = createContext<Ctx>({ saved: new Set(), save: () => {} });
export function SavedProvider({ children }: { children: React.ReactNode }) {
  const { user } = useSession(), [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => { let on = true; setSaved(new Set()); if (user) api.backed().then((d) => { if (on) setSaved(new Set(d.saved.map((s) => s.brand.slug))); }, () => {}); return () => { on = false; }; }, [user?.id]);
  const now = useRef(saved); now.current = saved;
  const put = useCallback((slug: string, on: boolean) => { const n = new Set(now.current); if (on) n.add(slug); else n.delete(slug); now.current = n; setSaved(n); }, []), send = useMemo(() => lastWins(api.save, put), [put]);
  const save = (slug: string) => { if (!user) return router.push("/login"); const on = !now.current.has(slug); tap(); put(slug, on); send(slug, on); };
  return <C value={{ saved, save }}>{children}</C>;
}
export const useSaved = () => useContext(C);
export function Save({ slug, name }: { slug: string; name: string }) {
  const { saved, save } = useSaved(), on = saved.has(slug);
  return <Pressable accessibilityRole="button" accessibilityLabel={`Save ${name}`} accessibilityState={{ selected: on }} onPress={() => save(slug)} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}><Svg width={22} height={22} viewBox="0 0 24 24" fill={on ? color.red : "none"} stroke={on ? color.red : color.ink} strokeWidth={2} strokeLinejoin="round"><Path d="M12 20.300S3.500 15.400 3.500 9.200C3.500 6.500 5.600 4.500 8 4.500c1.700 0 3.200.9 4 2.400.8-1.500 2.300-2.400 4-2.400 2.400 0 4.500 2 4.500 4.700 0 6.200-8.500 11.100-8.500 11.100z" /></Svg></Pressable>;
}
