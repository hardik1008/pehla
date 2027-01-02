"use client";
import { inr } from "@cashvapas/shared";
import { Bars } from "@cashvapas/web-ui/bars";
import { Copy } from "@cashvapas/web-ui/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@cashvapas/web-ui/api";
import { Icon } from "./icon";
import { SITE, standing, useBusiness } from "./shell";
const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
// Links sent before this app existed point at tabs of the old page.
const OLD: Record<string, string> = { "#orders": "/orders", "#offers": "/offers", "#store": "/connect", "#page": "/page" };
function SendAgain() {
  const { reload } = useBusiness(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  return <div className="call"><p><b>Made the changes?</b> Send your startup to our team again.{error && <span role="alert" className="error"> {error}</span>}</p><button className="btn small" disabled={busy} onClick={async () => { setBusy(true); setError(""); try { await api.sendBrand(); await reload(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>Send again</button></div>;
}
export function Home() {
  const { s, link } = useBusiness(), b = s.brand, router = useRouter(), at = standing({ s, link }), today = s.daily.at(-1), sum = (k: "clicks" | "orders" | "salesPaise") => s.daily.reduce((n, d) => n + d[k], 0), page = `${SITE}/b/${b.slug}`;
  useEffect(() => { const to = OLD[location.hash], top = new URLSearchParams(location.search).get("topup"); if (top) router.replace(`/money?topup=${encodeURIComponent(top)}`); else if (to) router.replace(to); }, [router]);
  const live = s.offers.some((o) => o.status === "live"), checking = !live && s.offers.some((o) => o.status === "review"), manual = link?.method === "manual";
  const steps: { what: string; about: string; state: "done" | "wait" | ""; href?: string; act?: string }[] = [
    { what: "Say how you take orders", about: link?.status === "live" ? "Connected and tested" : "Choose it, then run one test order", state: link?.status === "live" ? "done" : "", href: "/connect", act: link ? "Finish" : "Start" },
    { what: "Create your first offer", about: live ? "Live" : checking ? "Our team is checking it" : "Decide how much cashback buyers get", state: live ? "done" : checking ? "wait" : "", href: checking ? undefined : "/offers/new", act: "Create" },
    { what: "Add a photo of your startup", about: b.photos.length ? `${b.photos.length} added` : "It’s the first thing shoppers see", state: b.photos.length ? "done" : "", href: "/page", act: "Add" },
    { what: "Add money", about: b.fundsPaise > 0 ? `${inr(b.fundsPaise)} ready` : "It pays your customers’ cashback and our fee", state: b.fundsPaise > 0 ? "done" : "", href: "/money", act: "Add" },
    { what: "Our team checks your startup", about: b.status === "approved" ? "Approved" : b.status === "changes" ? "They asked for changes" : b.status === "rejected" ? "Not listed" : "We tell you when it’s done", state: b.status === "approved" ? "done" : "wait" }];
  const left = steps.filter((x) => x.state !== "done").length, setup = left > 0 && b.status !== "suspended";
  return <><div className="head"><h1>{b.name}</h1><span className={`tag ${at.tone}`}>{at.tag}</span></div>
    {s.waiting > 0 && <div className="call"><p><b>{s.waiting === 1 ? "1 customer is waiting." : `${s.waiting} customers are waiting.`}</b> Confirm once you have their money.</p><Link className="btn small" href="/orders">See who</Link></div>}
    {s.missing > 0 && <div className="call bad"><p><b>{s.missing === 1 ? "1 order needs your answer." : `${s.missing} orders need your answer.`}</b> You have 72 hours. After that, our team decides, and it counts against you.</p><Link className="btn small" href="/orders">Answer now</Link></div>}
    {at.why && <div className={`call ${at.tone === "bad" ? "bad" : ""}`}><p><b>{at.tag}.</b> {at.why}</p>{at.href && <Link className="btn small" href={at.href}>{at.act}</Link>}</div>}{b.status === "changes" && <SendAgain />}
    <div className="quick">{manual && <Link href="/sale" className="main"><Icon name="sale" />New sale</Link>}<Link href="/orders"><Icon name="orders" />See orders</Link><Link href="/offers/new"><Icon name="offers" />New offer</Link><Link href="/money"><Icon name="money" />Add money</Link>{!manual && <Link href="/page"><Icon name="page" />Your page</Link>}</div>
    {setup && <section className="panel" aria-labelledby="setup"><div className="split"><h2 id="setup">Get your first sale</h2><span className="soft">{steps.length - left} of {steps.length} done</span></div>
      <ol className="steps">{steps.map((x) => <li key={x.what} className={x.state}><div><b>{x.what}</b>{x.state === "done" && <i className="sr"> (done)</i>}<span>{x.about}</span></div>{!x.state && x.href && <Link className="btn small ghost" href={x.href} aria-label={`${x.act}: ${x.what}`}>{x.act}</Link>}</li>)}</ol></section>}
    {!setup && b.status === "approved" && b.customers === 0 && <section className="panel"><h2>You’re ready for your first customer</h2><p>Send this link to people who already buy from you. They get cashback, and you get your first numbered customer.</p><Copy label="Link to your page" value={page} /></section>}
    <dl className="stats"><div><dt>Sales today</dt><dd>{inr(today?.salesPaise ?? 0)}</dd></div><div><dt>Orders today</dt><dd>{today?.orders ?? 0}</dd></div><div><dt>Sales, 30 days</dt><dd>{inr(sum("salesPaise"))}</dd></div><div><dt>Funds left</dt><dd>{inr(b.fundsPaise)}</dd></div></dl>
    {sum("clicks") + sum("orders") > 0 ? <div className="charts"><Bars title="Sales a day" noun="Sales" money data={s.daily.map((d) => ({ label: short(d.day), n: d.salesPaise }))} /><Bars title="Visits a day" noun="visits" data={s.daily.map((d) => ({ label: short(d.day), n: d.clicks }))} /></div>
      : <section className="panel"><h2>Your last 30 days</h2><p>No visits or sales yet.{b.status === "approved" ? " Share your page to get your first customer." : ""} Charts appear here after your first one.</p></section>}</>;
}
