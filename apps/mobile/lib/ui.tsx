import { labelSvg, palette, type Category, type Offer } from "@cashvapas/shared";
import * as Haptics from "expo-haptics";
import { memo } from "react";
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, Text as T, TextInput, View, type TextInputProps, type TextProps } from "react-native";
import Svg, { Path, SvgXml } from "react-native-svg";
import { API_URL } from "./api";
export const color = { ink: "#1a1312", soft: "#655b58", line: "#e6e1df", wash: "#f6f4f3", red: "#d92f1c", redText: "#c02412", good: "#04695c", star: "#b56a00", night: "#1c1312", cream: "#fdf1e4", dim: "#c9b3ab" };
export const font = { display: "AnekLatin_800ExtraBold", body: "AnekLatin_400Regular", semi: "AnekLatin_600SemiBold", bold: "AnekLatin_700Bold" };
type V = "h1" | "h2" | "body" | "soft" | "semi";
export const Text = ({ v = "body", style, ...p }: TextProps & { v?: V }) => <T {...p} accessibilityRole={v === "h1" || v === "h2" ? "header" : p.accessibilityRole} style={[s[v], style]} />;
export const tap = () => { if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };
export const Label = memo(({ category, index }: { category: Category; index: number }) => <View accessible={false} style={{ aspectRatio: 1, width: "100%" }}><SvgXml xml={labelSvg(category, index)} width="100%" height="100%" /></View>);
type B = Offer["brand"];
export const imageUrl = (id: string, small = false) => `${API_URL}/v1/images/${id}${small ? "?w=480" : ""}`;
/** The startup's own photo, or its label artwork until it adds one. */
export const Photo = memo(({ brand: b, large }: { brand: Pick<B, "photo" | "category" | "palette">; large?: boolean }) => b.photo ? <Image accessible={false} source={{ uri: imageUrl(b.photo, !large) }} resizeMode="cover" style={{ width: "100%", aspectRatio: 1, borderRadius: 12, backgroundColor: color.wash }} /> : <View style={{ borderRadius: 12, overflow: "hidden" }}><Label category={b.category} index={b.palette} /></View>);
/** The numbered label a buyer keeps. */
export function Matchbox({ brand: b, number, width }: { brand: Pick<B, "category" | "palette" | "name">; number?: number; width: number }) {
  const p = palette(b.palette);
  return <View accessible accessibilityRole="image" accessibilityLabel={number ? `${b.name}, customer number ${number}` : b.name} style={{ width, borderRadius: 5, backgroundColor: p.ink, boxShadow: "0 10px 22px rgba(26,19,18,0.2)", overflow: "hidden" }}>
    <Label category={b.category} index={b.palette} /><View style={{ backgroundColor: p.paper, paddingHorizontal: 9, paddingTop: 8, paddingBottom: 6, flexDirection: "row", alignItems: "center", gap: 6 }}><Text numberOfLines={1} style={{ flex: 1, color: p.ink, fontFamily: font.bold, fontSize: 14, lineHeight: 19 }}>{b.name}</Text>{!!number && <Text style={{ color: p.ink, fontFamily: font.display, fontSize: 17, lineHeight: 21 }}>No. {number}</Text>}</View><View style={{ height: 11 }} /></View>;
}
export const Star = ({ size = 16, on = true }: { size?: number; on?: boolean }) => <Svg width={size} height={size} viewBox="0 0 24 24"><Path fill={on ? color.star : "#cbc3c0"} d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.500l-5.800 3.100 1.100-6.500L2.600 9.500l6.500-.9z" /></Svg>;
/** Where an order is, one step at a time. */
export const Trail = ({ steps }: { steps: { what: string; when?: string; state?: "done" | "off" }[] }) => <View style={{ paddingBottom: 6 }}>{steps.map((x, i) => { const c = x.state === "done" ? color.good : x.state === "off" ? color.redText : "#a79d99"; return <View key={x.what} accessible style={{ flexDirection: "row", gap: 12 }}>
  <View style={{ alignItems: "center", width: 14 }}><View style={{ width: 12, height: 12, borderRadius: 6, marginTop: 6, borderWidth: 2, borderColor: c, backgroundColor: x.state ? c : "#fff" }} />{i < steps.length - 1 && <View style={{ width: 2, flex: 1, backgroundColor: x.state ? c : color.line, marginBottom: -6 }} />}</View>
  <Text style={{ flex: 1, paddingBottom: 12 }}>{x.what}</Text><Text v="soft">{x.when}</Text></View>; })}</View>;
export const Row = ({ title, sub, children, onPress }: { title: string; sub?: string; children?: React.ReactNode; onPress?: () => void }) => { const inner = <><View style={{ flex: 1 }}><Text v="semi">{title}</Text>{!!sub && <Text v="soft">{sub}</Text>}</View>{children}</>, st = { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, borderTopWidth: 1, borderColor: color.line } as const; return onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={st}>{inner}</Pressable> : <View style={st}>{inner}</View>; };
export const Link = ({ title, onPress }: { title: string; onPress: () => void }) => <Pressable accessibilityRole="button" onPress={onPress} style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}><Text v="semi" style={{ color: color.redText, textDecorationLine: "underline" }}>{title}</Text></Pressable>;
export function Button({ title, onPress, busy, disabled, light, label }: { title: string; /** What a screen reader says, when the title alone isn't enough. */ label?: string; onPress: () => void; busy?: boolean; disabled?: boolean; light?: boolean }) {
  const off = disabled || busy;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={() => { tap(); onPress(); }}
    style={({ pressed }) => [s.btn, light && { backgroundColor: "#fff", borderWidth: 1.5, borderColor: color.line }, off && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.975 }] }]}>
    {busy ? <ActivityIndicator color={light ? color.ink : "#fff"} /> : <Text v="semi" style={{ color: light ? color.ink : "#fff", fontSize: 17, textAlign: "center" }}>{title}</Text>}</Pressable>;
}
export const Input = ({ label, style, ...p }: TextInputProps & { label: string }) => <View style={{ gap: 6 }}><Text v="semi">{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={color.soft} {...p} style={[s.input, style]} /></View>;
export const Problem = ({ children }: { children?: string }) => children ? <Text accessibilityLiveRegion="polite" v="semi" style={{ color: color.redText }}>{children}</Text> : null;
const s = StyleSheet.create({
  h1: { fontFamily: font.display, fontSize: 38, lineHeight: 42, letterSpacing: -0.8, color: color.ink }, h2: { fontFamily: font.display, fontSize: 25, lineHeight: 30, letterSpacing: -0.4, color: color.ink },
  body: { fontFamily: font.body, fontSize: 17, lineHeight: 25, color: color.ink }, soft: { fontFamily: font.body, fontSize: 16, lineHeight: 22, color: color.soft }, semi: { fontFamily: font.semi, fontSize: 17, lineHeight: 24, color: color.ink },
  btn: { minHeight: 54, borderRadius: 12, backgroundColor: color.red, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1.5, borderColor: color.line, paddingHorizontal: 14, fontSize: 16, fontFamily: font.body, color: color.ink, backgroundColor: "#fff" },
});
