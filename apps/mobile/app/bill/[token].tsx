import { gives, inr, offerTerms, wouldGet, type BillPage } from "@cashvapas/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { Lines } from "@/lib/goods";
import { Fact, Screen, Waiting } from "@/lib/screen";
import { useSession } from "@/lib/session";
import { Button, color, font, Problem, Text } from "@/lib/ui";
/** A sale the seller typed in. Saying yes means "this is my bill", and never that it's been paid. */
export default function Approve() {
  const { token } = useLocalSearchParams<{ token: string }>(), { user, who } = useSession(), [b, setB] = useState<BillPage>(), [gone, setGone] = useState(""), [lost, setLost] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setLost(""); try { const r = await api.bill(token); if (r.orderId) return router.replace(`/orders/${r.orderId}`); setB(r); } catch (e: any) { (e.status >= 400 && e.status < 500 && e.status !== 429 ? setGone : setLost)(e.message); } }, [token]);
  useEffect(() => { load(); }, [load, user?.id]);
  if (gone) return <Screen title="This code can’t be used"><Text>{gone}</Text><Button title="See your orders" onPress={() => router.replace("/orders")} /></Screen>;
  if (!b) return <Screen title="Check your bill"><Waiting error={lost} again={load} /></Screen>;
  const o = b.offer, member = !!user?.isMember;
  if (!o) return <Screen title={b.brand.name}><Text v="h2">No cashback here right now</Text><Text>The offer on this bill has closed. Pay the seller as usual; this purchase won’t earn anything.</Text></Screen>;
  const yes = async () => { if (busy) return; setBusy(true); setError(""); try { if (!(await who())) return router.push("/login"); const { id } = await api.approveBill(token, o.version); router.replace(`/orders/${id}`); } catch (x: any) { setError(x.message); if (x.code === "terms_changed" || x.status === 404) load(); } finally { setBusy(false); } };
  return <Screen title={b.brand.name}><Text v="soft">The seller made this bill for you</Text><View style={{ backgroundColor: color.wash, borderRadius: 16, padding: 18 }}><Text style={{ fontFamily: font.display, fontSize: 38, lineHeight: 44, color: color.redText }}>{inr(b.amountPaise)}</Text><Text>{o.title}, {gives(o, "cash", member)}</Text></View>
    {b.items.length > 0 && <Lines items={b.items} />}{!!o.details && <Text>{o.details}</Text>}<Text>You get <Text v="semi">{inr(wouldGet(o, b.amountPaise, member))}</Text> once the seller confirms they have your money</Text><Problem>{error}</Problem>
    <Button title={user ? "Yes, this is my bill" : "Sign in to continue"} busy={busy} onPress={yes} /><Text v="soft">If anything looks wrong, don’t continue. Ask the seller to make a new one. You pay them yourself, as usual. Cashvapas doesn’t take this payment.</Text>
    <View>{offerTerms(o, { member, stall: true, items: b.items.map((i) => i.name) }).map(([k, v]) => <Fact key={k} k={k} v={v} />)}</View></Screen>;
}
