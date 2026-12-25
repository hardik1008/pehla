import { labelSvg, palette, type Category } from "@pehla/shared";
import * as Haptics from "expo-haptics";
import { memo } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text as T, TextInput, View, type TextInputProps, type TextProps } from "react-native";
import { SvgXml } from "react-native-svg";
export const color = { ink: "#2b0f17", soft: "#6f5058", line: "#ecdcd9", wash: "#fff3df", red: "#d8321a", redText: "#bb2510", gold: "#ffc21a", teal: "#00766c", paper: "#ffffff", good: "#00665d" };
export const font = { display: "BagelFatOne_400Regular", body: "Figtree_400Regular", semi: "Figtree_600SemiBold", bold: "Figtree_800ExtraBold" };
type V = "h1" | "h2" | "body" | "soft" | "semi";
export const Text = ({ v = "body", style, ...p }: TextProps & { v?: V }) => <T {...p} accessibilityRole={v === "h1" || v === "h2" ? "header" : p.accessibilityRole} style={[s[v], style]} />;
export const tap = () => { if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };
export const Label = memo(({ category, index }: { category: Category; index: number }) => <View accessible={false} style={{ aspectRatio: 1, width: "100%" }}><SvgXml xml={labelSvg(category, index)} width="100%" height="100%" /></View>);
export function Matchbox({ category, index, name, width }: { category: Category; index: number; name: string; width: number }) {
  const p = palette(index);
  return <View accessible={false} style={{ width, borderRadius: 6, borderWidth: 3, borderColor: p.paper, backgroundColor: p.ink, boxShadow: "12px 14px 0 rgba(59,13,20,0.2)", overflow: "hidden" }}>
    <Label category={category} index={index} /><View style={{ backgroundColor: p.paper, padding: 10 }}><Text v="h2" numberOfLines={1} adjustsFontSizeToFit style={{ textAlign: "center", color: p.ink, fontSize: width / 9 }}>{name}</Text></View><View style={{ height: 16 }} /></View>;
}
export function Button({ title, onPress, busy, disabled, light, gold }: { title: string; onPress: () => void; busy?: boolean; disabled?: boolean; light?: boolean; gold?: boolean }) {
  const off = disabled || busy;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={() => { tap(); onPress(); }}
    style={({ pressed }) => [s.btn, light && { backgroundColor: color.wash }, gold && { backgroundColor: color.gold }, off && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.975 }] }]}>
    {busy ? <ActivityIndicator color={light || gold ? color.ink : "#fff"} /> : <Text v="semi" style={{ color: light || gold ? color.ink : "#fff", fontSize: 17, textAlign: "center" }}>{title}</Text>}</Pressable>;
}
export const Input = ({ label, style, ...p }: TextInputProps & { label: string }) => <View style={{ gap: 6 }}><Text v="semi">{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={color.soft} {...p} style={[s.input, style]} /></View>;
export const Problem = ({ children }: { children?: string }) => children ? <Text accessibilityLiveRegion="polite" v="semi" style={{ color: color.redText }}>{children}</Text> : null;
const s = StyleSheet.create({
  h1: { fontFamily: font.display, fontSize: 36, lineHeight: 40, color: color.ink }, h2: { fontFamily: font.display, fontSize: 24, lineHeight: 29, color: color.ink },
  body: { fontFamily: font.body, fontSize: 16, lineHeight: 23, color: color.ink }, soft: { fontFamily: font.body, fontSize: 15, lineHeight: 21, color: color.soft }, semi: { fontFamily: font.semi, fontSize: 16, lineHeight: 22, color: color.ink },
  btn: { minHeight: 54, borderRadius: 14, backgroundColor: color.red, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1.5, borderColor: color.line, paddingHorizontal: 14, fontSize: 16, fontFamily: font.body, color: color.ink, backgroundColor: "#fff" },
});
