import { gives, inr, type Product } from "@cashvapas/shared";
import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { color, font, Photo, tap, Text } from "./ui";
export const price = (p: Product) => (p.pricePaise === null ? "Ask for the price" : inr(p.pricePaise));
export const starts = (s: string) => new Date(s).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
/** Its own photo, or the startup's label. Never somebody else's picture. */
export const ProductPhoto = ({ p, large }: { p: Product; large?: boolean }) => <Photo brand={{ photo: p.photo, category: p.brand.category, palette: p.brand.palette }} large={large} />;
export function ProductCard({ p, width, own }: { p: Product; width: number; own?: boolean }) {
  const rate = p.offer && p.brand.reward !== "none" ? gives(p.offer, p.brand.reward) : "";
  return <Pressable accessibilityRole="link" accessibilityLabel={[p.name, own ? "" : p.brand.name, p.available ? price(p) : "Not available", rate].filter(Boolean).join(". ")} onPress={() => { tap(); router.push(`/p/${p.id}`); }} style={({ pressed }) => ({ width, marginBottom: 22, opacity: pressed ? 0.8 : 1 })}><View style={{ opacity: p.available ? 1 : 0.5 }}><ProductPhoto p={p} /></View>
    {!p.available && <View style={{ position: "absolute", top: 8, left: 8, backgroundColor: color.ink, borderRadius: 7, paddingHorizontal: 9, paddingTop: 5, paddingBottom: 3 }}><Text v="semi" style={{ color: "#fff", fontSize: 13, lineHeight: 17 }}>Not available</Text></View>}
    <Text v="semi" numberOfLines={2} style={{ marginTop: 9 }}>{p.name}</Text>{!own && <Text v="soft" numberOfLines={1} style={{ fontSize: 15, lineHeight: 20 }}>{p.brand.name}</Text>}<Text style={{ fontFamily: font.bold, marginTop: 3 }}>{price(p)}</Text>{!!p.startsAt && <Text v="soft" style={{ fontSize: 15, lineHeight: 20 }}>{starts(p.startsAt)}</Text>}{!!rate && <Text style={{ color: color.redText, fontFamily: font.bold }}>{rate}</Text>}</Pressable>;
}
