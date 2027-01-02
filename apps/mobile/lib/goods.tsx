import { inr, type Basket, type BillGood, type BillItem } from "@cashvapas/shared";
import { Pressable, View } from "react-native";
import { Button, color, font, tap, Text } from "./ui";
/** A menu to pick from, by heading. */
export function Goods({ goods, basket, set }: { goods: BillGood[]; basket: Basket; set: (b: Basket) => void }) {
  const put = (id: string, n: number) => { tap(); set({ ...basket, [id]: Math.max(0, Math.min(99, n)) }); }, key = (label: string, sign: string, press: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={press} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color.wash, alignItems: "center", justifyContent: "center" }}><Text v="semi" style={{ fontSize: 22 }}>{sign}</Text></Pressable>;
  return <View style={{ gap: 12 }}>{[...new Set(goods.map((g) => g.section))].map((h) => <View key={h}>{!!h && <Text v="semi" style={{ color: color.soft }}>{h}</Text>}{goods.filter((g) => g.section === h).map((g) => { const n = basket[g.id] ?? 0; return <View key={g.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: color.line }}><View style={{ flex: 1 }}><Text v="semi">{g.name}</Text><Text v="soft">{inr(g.pricePaise)}</Text></View>
    {n ? <>{key(`One less ${g.name}`, "−", () => put(g.id, n - 1))}<Text accessibilityLabel={`${g.name}, ${n}`} style={{ fontFamily: font.bold, minWidth: 22, textAlign: "center" }}>{n}</Text>{key(`One more ${g.name}`, "+", () => put(g.id, n + 1))}</> : <Button light title="Add" label={`Add ${g.name}`} onPress={() => put(g.id, 1)} />}</View>; })}</View>)}</View>;
}
export const Lines = ({ items }: { items: Pick<BillItem, "name" | "qty" | "pricePaise">[] }) => <View style={{ gap: 6 }}>{items.map((i, k) => <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", gap: 16 }}><Text style={{ flex: 1 }}>{i.qty} × {i.name}</Text><Text>{inr(i.pricePaise * i.qty)}</Text></View>)}</View>;
