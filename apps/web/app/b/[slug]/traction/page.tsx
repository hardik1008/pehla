import { ApiError, inr } from "@cashvapas/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bars } from "@cashvapas/web-ui/bars";
import { serverApi } from "@/lib/server";
export const metadata: Metadata = { title: "Verified numbers", robots: { index: false } };
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
export default async function Traction({ params }: { params: Promise<{ slug: string }> }) {
  const t = await serverApi.traction((await params).slug).catch((e) => { if (e instanceof ApiError && e.status === 404) notFound(); throw e; });
  const month = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });
  return <section className="band desk"><div><h1>{t.brand.name}</h1><p>Orders that came through Cashvapas{t.since && ` since ${day(t.since)}`}, counted once they can’t be returned any more. {t.waiting > 0 && `${t.waiting} newer ${t.waiting === 1 ? "order is" : "orders are"} still in the return window and not counted. `}{t.brand.name} chose to share this page and can’t edit the numbers.</p></div>
    <dl className="stats"><div><dt>Sales</dt><dd>{inr(t.salesPaise)}</dd></div><div><dt>Orders</dt><dd>{t.orders}</dd></div><div><dt>Buyers</dt><dd>{t.buyers}</dd></div><div><dt>Bought again</dt><dd>{t.buyers ? `${Math.round((t.repeatBuyers / t.buyers) * 100)}%` : "None yet"}</dd></div></dl>
    <div className="charts"><Bars title="Orders a month" noun="orders" data={t.months.map((m) => ({ label: month(m.month), n: m.orders }))} /><Bars title="New customers a month" noun="new customers" data={t.months.map((m) => ({ label: month(m.month), n: m.newCustomers }))} /></div>
    <p className="soft">{t.automatic === t.orders ? "Every order was reported automatically by their store." : `${t.automatic} of ${t.orders} orders were reported automatically by their store. The rest were entered by hand or approved after a shopper told us they were missing.`} <Link href={`/b/${t.brand.slug}`}>See their page</Link></p></section>;
}
