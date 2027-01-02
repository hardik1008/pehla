"use client";
import type { Connection, ConnectMethod } from "@cashvapas/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { Checks, Log, NAMES } from "@cashvapas/web-ui/connection";
import { Copy } from "@cashvapas/web-ui/form";
import { useConfirm } from "@cashvapas/web-ui/confirm";
import { api } from "@cashvapas/web-ui/api";
import Link from "next/link";
import { SITE, useBusiness } from "./shell";
const WAYS: [ConnectMethod, string, string][] = [
  ["shopify", "Shopify", "Orders and refunds report themselves"], ["woocommerce", "WooCommerce", "For WordPress stores"],
  ["api", "My own website", "A developer adds one signed call"], ["manual", "In chats or in person", "You enter each sale with the customer’s code"]];
/** The number or username they gave when they signed up, so nobody types it twice. */
const known = (url: string) => { const w = url.match(/wa\.me\/(?:91)?(\d{10})$/), i = url.match(/instagram\.com\/([\w.]+)/); return i ? { channel: "instagram", handle: i[1]! } : { channel: "whatsapp", handle: w?.[1] ?? "" }; };
export function ConnectStore() {
  const { s, reload: changed } = useBusiness(), brandId = s.brand.id, from = known(s.brand.websiteUrl), guard = useConfirm(), [c, setC] = useState<Connection | null>(), [method, setMethod] = useState<ConnectMethod>(), [found, setFound] = useState<ConnectMethod>(), [changing, setChanging] = useState(false), [secret, setSecret] = useState<string | null>(null), [pasted, setPasted] = useState(""), [channel, setChannel] = useState(from.channel), [handle, setHandle] = useState(from.handle), [test, setTest] = useState<{ url: string; code: string | null }>(), [error, setError] = useState(""), [busy, setBusy] = useState(false), was = useRef<string>(undefined);
  const load = useCallback(async () => { try { const { connection: x } = await api.connection(); setC(x); const at = `${x?.method} ${x?.status}`; if (was.current && was.current !== at) changed(); was.current = at; } catch (e) { setError((e as Error).message); } }, [changed]);
  useEffect(() => { load(); }, [load]);
  // While a test is running, steps tick off by themselves.
  useEffect(() => { if (!c || (c.status === "live" && !test)) return; const t = setInterval(() => { if (!document.hidden) load(); }, 3000); return () => clearInterval(t); }, [c?.status, !!c, !!test, load]);
  const choosing = c === null || changing;
  useEffect(() => { if (choosing) api.detectStore().then((d) => { setFound(d.opened || d.method === "manual" ? d.method : undefined); setMethod((m) => m ?? d.method); }, () => {}); }, [choosing]);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const title = <div className="head"><h1>How you take orders</h1></div>;
  if (c === undefined) return <>{title}{error ? <p role="alert" className="error">{error}</p> : <p aria-busy>Checking your connection…</p>}</>;
  // Stores keep this address for years, so it is the shop's and not this app's.
  const origin = SITE, hook = `${origin}/api/v1/hooks/${brandId}`, problem = error && <p role="alert" className="error">{error}</p>;
  if (choosing) return <>{title}<form className="panel" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await guard(() => api.connect({ method: method!, settings: method === "manual" ? { channel, handle } : {}, ...(method === "shopify" && { secret: pasted }) })); setSecret(r.secret); setTest(undefined); setChanging(false); }); }}>
    <div className="wizard" style={{ display: "block" }}><div className="flow"><h2>How do you take orders?</h2><p>We need to hear about each sale, so your buyers get their cashback without chasing you.</p>
      <div className="ways" role="radiogroup" aria-label="How you take orders">{WAYS.map(([id, name, about]) => <label key={id} className="way"><input type="radio" name="way" checked={method === id} onChange={() => setMethod(id)} />{found === id && <span className="found">Found on your site</span>}{name}<small>{about}</small></label>)}</div>
      {method === "shopify" && <><ol className="do"><li>In Shopify, open Settings, then Notifications, then Webhooks.</li><li>Create three webhooks in JSON: <b>Order payment</b>, <b>Order cancellation</b> and <b>Refund create</b>. Use this address for all three.<Copy label="Webhook address" value={hook} /></li><li>Copy the signing secret shown below the webhooks and paste it here.</li></ol><div className="field"><label htmlFor="sec">Signing secret</label><input id="sec" required autoComplete="off" value={pasted} onChange={(e) => setPasted(e.target.value)} /></div></>}
      {method === "manual" && <><div className="tabs" role="group" aria-label="Where you sell">{[["whatsapp", "WhatsApp"], ["instagram", "Instagram"]].map(([id, name]) => <button key={id} type="button" aria-pressed={channel === id} onClick={() => { setChannel(id!); setHandle(""); }}>{name}</button>)}</div><div className="field"><label htmlFor="handle">{channel === "whatsapp" ? "WhatsApp number customers reach you on" : "Instagram username"}</label><input id="handle" required inputMode={channel === "whatsapp" ? "tel" : "text"} value={handle} onChange={(e) => setHandle(e.target.value)} /></div></>}
      {problem}{c?.status === "live" && <p className="note">Changing this hides your offers until the new connection passes its test.</p>}
      <button className="btn" disabled={busy || !method}>{busy ? "Connecting…" : "Continue"}</button>{changing && <button type="button" className="link" onClick={() => setChanging(false)}>Keep {NAMES[c!.method]}</button>}</div></div></form></>;
  const testing = <>{test ? <>{test.code ? <><p>Your test code is <b>{test.code}</b>. Enter it in New sale with any amount, as if a customer had paid you. It costs nothing.</p><Link className="btn" href="/sale">Open New sale</Link></> : <><p>Open this link and order something small. Test orders never cost you cashback.</p><Copy label="Test link" value={test.url} /><a className="btn" href={test.url} target="_blank" rel="noopener">Open test link</a></>}</> : null}
    <button className={`btn ${test ? "ghost" : ""}`} disabled={busy} onClick={() => run(async () => setTest(await api.testConnection()))}>{busy ? "Checking your page…" : test || c.testStarted ? "Start a new test" : "Start the test"}</button></>;
  return <>{title}<div className="panel"><div className="wizard"><div className="flow">
      {c.status === "live" ? <><h2>{{ api: "Your website is connected", manual: "You enter each sale yourself", shopify: "Shopify is connected", woocommerce: "WooCommerce is connected", network: "Your network is connected", tag: "Your store is connected" }[c.method]}</h2><p className="good">Everything works. We keep checking your store and tell you if something breaks.</p></> : c.status === "failing" ? <><h2>Your store needs attention</h2><p className="error">{c.problem}</p><p>Shoppers can’t see your offers until this is fixed. {c.problem?.startsWith("Shoppers are visiting") ? "A passing test brings you back." : "We look again every ten minutes and bring you back by ourselves."}</p></> : <><h2>Prove it works</h2><p>Your offers go live after each step passes.</p></>}
      {secret && <div className="note"><b>Your secret, shown once</b><Copy label="Secret" value={secret} /></div>}
      {c.status !== "live" && c.method === "woocommerce" && <ol className="do"><li>In WordPress, open WooCommerce, then Settings, Advanced, Webhooks, and add one.</li><li>Set the status to Active and the topic to <b>Order updated</b>.</li><li>Paste this delivery URL, and the secret above.<Copy label="Delivery URL" value={hook} /></li></ol>}
      {c.status !== "live" && c.method === "api" && <><p>A visitor from Cashvapas arrives with <code>cashvapas_click</code> in the address. Save it with their order, then call us from your server when they pay. <a href={`${SITE}/connect-guide`} target="_blank" rel="noopener">Read the full guide</a></p><pre tabIndex={0}>{`const body = JSON.stringify({ clickId, orderId, amountPaise });
const ts = Math.floor(Date.now() / 1000).toString();
await fetch("${origin}/api/v1/orders", { method: "POST", body, headers: {
  "content-type": "application/json",
  "x-cashvapas-brand": "${brandId}",
  "x-cashvapas-timestamp": ts,
  "x-cashvapas-signature": createHmac("sha256", process.env.CASHVAPAS_SECRET)
    .update(ts + "." + body).digest("hex"),
}});`}</pre></>}
      {problem}{c.status === "live" ? <details><summary>Test it again</summary><div className="flow" style={{ marginTop: 14 }}>{testing}</div></details> : testing}
      <div><h3 style={{ marginTop: 20 }}>Messages from your store</h3><Log c={c} /></div></div>
    <aside className="slip"><Checks c={c} /><p style={{ marginTop: 22 }}><button className="link" onClick={() => { setMethod(c.method); setChanging(true); }}>Change how I take orders</button></p></aside></div></div></>;
}
