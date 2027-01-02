import { BRAND_CHECKS, gives, hoursLines, inr, pct, wouldGet, worth, type BrandPage, type Hours, type Offer } from "@cashvapas/shared";
import { router, Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, Share, useWindowDimensions, View } from "react-native";
import { api, WEB_URL } from "@/lib/api";
import { Drops } from "@/lib/drops";
import { ProductCard } from "@/lib/product";
import { Save } from "@/lib/saved";
import { Fact } from "@/lib/screen";
import { useSession } from "@/lib/session";
import { Terms } from "@/lib/terms";
import { useVisit } from "@/lib/visit";
import { Button, color, font, imageUrl, Link, Matchbox, Photo, Problem, Star, tap, Text } from "@/lib/ui";
export default function BrandScreen() {
  const { width } = useWindowDimensions(), pic = Math.min(width - 40, 520);
  const { slug, r } = useLocalSearchParams<{ slug: string; r?: string }>();
  const [d, setD] = useState<BrandPage>(), [error, setError] = useState("");
  const load = useCallback(() => { setError(""); api.brand(slug).then(setD, (e) => setError(e.message)); }, [slug]);
  useEffect(load, [load]);
  if (!d) return <View style={{ padding: 20, gap: 16 }}>{error ? <><Problem>{error}</Problem><Button title="Try again" onPress={load} /></> : <ActivityIndicator color={color.red} />}</View>;
  const { brand: b, offers, reviews, products, checks, contact, places } = d;
  return <ScrollView contentContainerStyle={{ paddingBottom: 48 }}><Stack.Screen options={{ title: "" }} />
    {b.photos.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={pic + 10} decelerationRate="fast" contentContainerStyle={{ gap: 10, paddingHorizontal: 20 }}>{b.photos.map((id, i) => <Image key={id} accessibilityLabel={`${b.name}, photo ${i + 1} of ${b.photos.length}`} source={{ uri: imageUrl(id) }} style={{ width: pic, height: pic, borderRadius: 12, backgroundColor: color.wash }} />)}</ScrollView> : <View style={{ width: pic, alignSelf: "center" }}><Photo brand={b} large /></View>}
    <View style={{ padding: 20, gap: 10 }}><View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}><Text v="h1" style={{ flex: 1 }}>{b.name}</Text><Save slug={b.slug} name={b.name} /></View><Text v="soft" style={{ fontSize: 19, lineHeight: 26 }}>{b.tagline}</Text>
      {(!!b.rating || b.customers > 0) && <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>{!!b.rating && <><Star /><Text v="semi" style={{ fontSize: 16, marginRight: 10 }}>{b.rating} from {b.ratings} buyers</Text></>}{b.customers > 0 && <Text v="soft">{b.customers} {b.customers === 1 ? "customer" : "customers"} from Cashvapas</Text>}</View>}
      <View style={{ borderRadius: 16, overflow: "hidden" }}><Drops slug={b.slug} sharedBy={r} /></View>
      {offers.length ? offers.map((o) => <OfferPanel key={o.id} o={o} sharedBy={r} items={products.filter((p) => o.productIds.includes(p.id)).map((p) => p.name)} />) : <Text>There’s no cashback here right now.</Text>}
      {products.length > 0 && <><Text v="h2" style={{ marginTop: 20, marginBottom: 4 }}>What they sell</Text><View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14 }}>{products.map((p) => <ProductCard key={p.id} p={p} width={(width - 40 - 14) / 2} own />)}</View></>}
      <Find c={contact} places={places} />
      {!!b.story && <><Text v="h2" style={{ marginTop: 20 }}>The story</Text><Text>{b.story}</Text></>}{b.traction && <Link title="See their verified numbers" onPress={() => WebBrowser.openBrowserAsync(`${WEB_URL}/b/${b.slug}/traction`)} />}
      {reviews.length > 0 && <><Text v="h2" style={{ marginTop: 20 }}>From people who bought it</Text>{reviews.map((x) => <View key={x.id} style={{ gap: 4, paddingVertical: 14, borderBottomWidth: 1, borderColor: color.line }}><View accessible accessibilityLabel={`${x.rating} out of 5, customer ${x.number}`} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} on={n <= x.rating} />)}<Text v="soft" style={{ marginLeft: "auto" }}>Customer {x.number}</Text></View>{!!x.body && <Text>{x.body}</Text>}{!!x.reply && <Text v="soft" style={{ marginTop: 4 }}>{b.name}: {x.reply}</Text>}</View>)}</>}
      {!b.partner && <View style={{ borderWidth: 1, borderColor: color.line, borderRadius: 16, padding: 18, gap: 10, marginTop: 20 }}><Text v="h2">What we checked</Text>{checks.length ? BRAND_CHECKS.flatMap((k) => { const c = checks.find((x) => x.item === k.id); return c ? [<View key={k.id}><Text v="semi" style={{ color: color.good }}>✓ {k.name}</Text><Text v="soft">{k.about} Checked on {new Date(c.checkedAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}.</Text></View>] : []; }) : <Text>Our team looked at this startup before it was listed. We haven’t recorded any of our closer checks yet.</Text>}<Text v="soft">You buy from {b.name}, not from us. We don’t check every order or product.</Text></View>}
      {!b.partner && <View style={{ flexDirection: "row", alignItems: "center", gap: 20, backgroundColor: color.wash, borderRadius: 16, padding: 18, marginTop: 20 }}><Matchbox brand={b} number={b.customers + 1} width={128} /><View style={{ flex: 1, gap: 4 }}><Text v="semi">Customer {b.customers + 1} could be you.</Text><Text>Your first order gets you this numbered label, for good.</Text></View></View>}</View></ScrollView>;
}
const Open = ({ now }: { now: boolean | null }) => now === null ? null : <Text v="semi" style={{ color: now ? color.good : color.soft }}>{now ? "Open now" : "Closed now"}</Text>;
const Times = ({ of }: { of: Hours }) => <View>{hoursLines(of).map(([d, t]) => <Fact key={d} k={d} v={t} />)}</View>;
/** Where they are, when they're open and how to reach them. Only what the startup wrote itself. */
function Find({ c, places }: { c: BrandPage["contact"]; places: BrandPage["places"] }) {
  const go = (url: string) => () => { Linking.openURL(url).catch(() => {}); };
  if (!places.length && !c.hours && !c.serviceArea && !c.phone && !c.whatsapp && !c.instagram && !c.contactEmail) return null;
  return <View style={{ gap: 10, marginTop: 20 }}><Text v="h2">Find them</Text>{c.hours && <><Open now={c.openNow} /><Times of={c.hours} /></>}{!!c.serviceArea && <Text>Delivers or meets: {c.serviceArea}</Text>}
    {places.map((p) => <View key={p.name} style={{ gap: 4 }}><Text v="semi">{p.name}</Text>{!!p.address && <Text>{p.address}</Text>}<Open now={p.openNow} />{p.hours && <Times of={p.hours} />}</View>)}
    {!!c.phone && <Link title={`Call ${c.phone}`} onPress={go(`tel:${c.phone}`)} />}{!!c.whatsapp && <Link title="Message on WhatsApp" onPress={go(`https://wa.me/${c.whatsapp.slice(1)}`)} />}{!!c.instagram && <Link title={`@${c.instagram} on Instagram`} onPress={go(`https://instagram.com/${c.instagram}`)} />}{!!c.contactEmail && <Link title={c.contactEmail} onPress={go(`mailto:${c.contactEmail}`)} />}
    <Text v="soft">The startup wrote these. Buying through a message alone doesn’t earn cashback: start from an offer here first.</Text></View>;
}
function OfferPanel({ o, sharedBy, items }: { o: Offer; sharedBy?: string; items?: string[] }) {
  const { user, who } = useSession(), visit = useVisit(), [spend, setSpend] = useState(1000), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const r = o.brand.reward, rate = gives(o, r, !!user?.isMember), back = wouldGet(o, spend * 100, !!user?.isMember, r);
  async function shop() {
    setBusy(true); setError("");
    try { if (r !== "none" && !(await who())) return router.push("/login"); await visit(o.brand.name, await api.click(o.id, sharedBy)); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const share = () => user ? Share.share({ message: `${gives(o, r)} at ${o.brand.name}: ${WEB_URL}/b/${o.brand.slug}?r=${user.refCode}` }).catch(() => {}) : router.push("/login");
  return <View style={{ gap: 14, marginTop: 10 }}><Text v="semi" style={{ fontSize: 19 }}>{o.title}</Text>
    {r === "none" ? <Text>{o.brand.name} doesn’t give cashback through us. Going through this link costs you nothing extra and helps us run the app.</Text> : <View style={{ backgroundColor: color.wash, borderRadius: 16, padding: 16, gap: 12 }}><Text>If you spend</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>{[500, 1000, 2500, 5000].map((n) => <Pressable key={n} accessibilityRole="button" accessibilityState={{ selected: n === spend }} onPress={() => { tap(); setSpend(n); }} style={{ flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: n === spend ? color.ink : "#fff" }}><Text v="semi" style={{ color: n === spend ? "#fff" : color.ink }}>{inr(n * 100)}</Text></Pressable>)}</View>
      <Text accessibilityLiveRegion="polite"><Text style={{ fontFamily: font.bold, fontSize: 32, lineHeight: 38, color: color.redText }}>{worth(back, r)}</Text> {r === "points" ? "come" : "comes"} back to you</Text></View>}
    <Terms o={o} member={!!user?.isMember} items={items} />{!!o.details && <Text v="soft">{o.details}</Text>}
    <Button title={r === "none" ? `Shop at ${o.brand.name}` : user ? `Shop and get ${rate}` : `Sign in and get ${rate}`} onPress={shop} busy={busy} /><Problem>{error}</Problem>
    {o.sharerBps > 0 && <Button light title={`Share and earn ${pct(o.sharerBps)}`} onPress={share} />}
    {r === "points" && <Text v="soft">One point is worth one rupee. Swap your points for a gift card in your wallet.</Text>}{o.brand.partner && r !== "none" && <Text v="soft">The store pays us a commission and we share it with you. Orders can take a few days to show up.</Text>}</View>;
}
