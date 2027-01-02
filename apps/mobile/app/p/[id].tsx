import { gives, inr, wouldGet, worth, type BrandPage, type Offer, type Product } from "@cashvapas/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { api } from "@/lib/api";
import { price, ProductCard, ProductPhoto, starts } from "@/lib/product";
import { Screen, Waiting } from "@/lib/screen";
import { useSession } from "@/lib/session";
import { Terms } from "@/lib/terms";
import { Button, color, font, Link, Problem, Text } from "@/lib/ui";
import { useVisit } from "@/lib/visit";
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { width } = useWindowDimensions(), w = (Math.min(width, 680) - 40 - 14) / 2, [d, setD] = useState<{ p: Product; page: BrandPage }>(), [error, setError] = useState("");
  const load = useCallback(async () => { setError(""); try { const { product: p } = await api.product(id); setD({ p, page: await api.brand(p.brand.slug) }); } catch (e) { setError((e as Error).message); } }, [id]);
  useEffect(() => { load(); }, [load]);
  if (!d) return <Screen><Waiting error={error} again={load} /></Screen>;
  const { p, page } = d, offer = page.offers.find((o) => o.id === p.offer?.id), more = page.products.filter((x) => x.id !== p.id && x.available).slice(0, 4);
  return <Screen refresh={load}><ProductPhoto p={p} large /><Text v="h1">{p.name}</Text><Text style={{ fontFamily: font.bold, fontSize: 25, lineHeight: 31 }}>{price(p)}</Text>{!!p.startsAt && <Text v="semi">{starts(p.startsAt)}{!!p.venue && `, ${p.venue}`}</Text>}
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 5 }}><Text v="soft">{p.kind === "service" ? "A service" : p.kind === "event" ? "An event" : "Sold"} by</Text><Link title={p.brand.name} onPress={() => router.push(`/b/${p.brand.slug}`)} /></View>{!!p.about && <Text>{p.about}</Text>}
    {!p.available ? <Text><Text v="semi">Not available right now.</Text> {p.brand.name} marked it as run out.</Text> : offer ? <Buy p={p} o={offer} /> : <><Text>There’s no cashback on this right now.</Text><Button light title={`See ${p.brand.name}`} onPress={() => router.push(`/b/${p.brand.slug}`)} /></>}
    {more.length > 0 && <><Text v="h2" style={{ marginTop: 16 }}>More from {p.brand.name}</Text><View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14 }}>{more.map((x) => <ProductCard key={x.id} p={x} width={w} own />)}</View></>}</Screen>;
}
function Buy({ p, o }: { p: Product; o: Offer }) {
  const { user, who } = useSession(), visit = useVisit(), [busy, setBusy] = useState(false), [error, setError] = useState(""), r = o.brand.reward, rate = gives(o, r, !!user?.isMember);
  const get = p.pricePaise !== null && r !== "none" ? wouldGet(o, p.pricePaise, !!user?.isMember, r) : null;
  const shop = async () => { setBusy(true); setError(""); try { if (r !== "none" && !(await who())) return router.push("/login"); await visit(p.brand.name, await api.click(o.id, undefined, p.id)); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <View style={{ gap: 14 }}>{get !== null && <Text><Text style={{ fontFamily: font.bold, fontSize: 30, lineHeight: 36, color: color.redText }}>{worth(get, r)}</Text> {r === "points" ? "come" : "comes"} back to you if you pay {inr(p.pricePaise!)}</Text>}<Terms o={o} member={!!user?.isMember} items={o.productIds.length ? [p.name] : undefined} />
    <Button title={r === "none" ? `Shop at ${p.brand.name}` : user ? `Buy and get ${rate}` : `Sign in and get ${rate}`} busy={busy} onPress={shop} /><Problem>{error}</Problem><Text v="soft">You pay {p.brand.name} directly. They set the price, and it may have changed since they listed it.</Text></View>;
}
