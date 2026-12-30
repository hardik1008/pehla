import type { Connection, ConnectMethod } from "@cashvapas/shared";
export const NAMES: Record<ConnectMethod, string> = { shopify: "Shopify", woocommerce: "WooCommerce", api: "Your own website", manual: "Instagram or WhatsApp", network: "Affiliate network", tag: "Partner ID in the link" };
const STEP = { link: "Your page keeps our tracking code", order: "A test order arrives", repeat: "The same order sent twice counts once", return: "A return arrives" };
const HOW: Record<ConnectMethod, Record<string, string>> = {
  shopify: { order: "Place a small order through the test link and pay for it.", return: "Cancel or refund that order in Shopify." },
  woocommerce: { order: "Place a small order through the test link and mark it as processing.", return: "Cancel or refund that order in WooCommerce." },
  api: { order: "Send us an order with the cashvapas_click value from the test link.", repeat: "Send exactly the same order again.", return: "Send a return for it." },
  manual: { order: "Enter the test code and any amount, as if a customer had ordered." }, network: { order: "Ask the network to send a test sale with this link’s sub ID." }, tag: {} };
const OUTCOME = { recorded: "Counted", repeat: "Repeat, ignored", returned: "Return handled", test: "Test", ignored: "Not counted", rejected: "Refused" };
export function Checks({ c }: { c: Connection }) {
  return <ol className="checks">{c.steps.map((s) => <li key={s.id} className={s.done ? "done" : s.note ? "bad" : ""}><b>{STEP[s.id]}</b><span>{s.note ?? HOW[c.method][s.id] ?? "We check this when the test starts."}</span></li>)}</ol>;
}
export function Log({ c }: { c: Connection }) {
  return c.log.length ? <ul className="rows">{c.log.map((l) => <li key={l.id}><div><b>{OUTCOME[l.outcome]}{l.orderRef && `: ${l.orderRef}`}</b>{l.reason && <span>{l.reason}</span>}</div><div><span>{new Date(l.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></div></li>)}</ul> : <p className="soft" style={{ marginTop: 12 }}>Nothing yet. Every message the store sends shows up here, with what we did about it.</p>;
}
