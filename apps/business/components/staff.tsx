"use client";
import type { Studio } from "@cashvapas/shared";
import { api } from "@cashvapas/web-ui/api";
import { useUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "./icon";
import { Orders } from "./orders";
import { NewSale } from "./sale";
import { SalesContext, signOut } from "./shell";
type Work = NonNullable<Studio["workplace"]>;
/** What someone who works at a startup sees: sales, and nothing about money or settings. The API refuses the rest too. */
export function Staff({ work, path, reload }: { work: Work; path: string; reload: () => Promise<unknown> }) {
  const { user, setUser } = useUser(), here = (p: string) => (path === p || (p === "/orders" && path === "/") ? "page" as const : undefined), out = () => signOut(setUser);
  const links = <><Link href="/orders" aria-current={here("/orders")}><Icon name="orders" /><span>Orders</span></Link>{work.manual && <Link href="/sale" aria-current={here("/sale")}><Icon name="sale" /><span>New sale</span></Link>}<Link href="/more" aria-current={here("/more")}><Icon name="more" /><span>More</span></Link></>;
  const mark = <Link href="/orders" className="wordmark" aria-label="Cashvapas Business, orders">Cashvapas<small>Business</small></Link>;
  return <SalesContext value={{ manual: work.manual, connected: work.manual, owner: false, outOfFunds: false, reload }}><div className="shell"><nav className="side" aria-label="Main">{mark}{links}<div className="me"><span>{user?.email ?? user?.phone}</span><button className="link" onClick={out}>Sign out</button></div></nav>
    <header className="bar">{mark}<span className="where">{work.name}</span></header>
    <main id="main">{path === "/" || path === "/orders" ? <Orders /> : path === "/sale" ? <NewSale /> : path === "/more" ? <StaffMore work={work} reload={reload} out={out} />
      : <div className="panel"><h1>Only the owner can open this</h1><p>You enter sales and look up orders for {work.name}. Ask the owner if you need something else.</p><Link className="btn" href="/orders">Go to orders</Link></div>}</main>
    <nav className="dock" aria-label="Main, at the bottom" style={{ gridTemplateColumns: `repeat(${work.manual ? 3 : 2},minmax(0,1fr))` }}>{links}</nav></div></SalesContext>;
}
function StaffMore({ work, reload, out }: { work: Work; reload: () => Promise<unknown>; out: () => void }) {
  const [sure, setSure] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false), router = useRouter(), { user } = useUser();
  const leave = async () => { setBusy(true); try { await api.leaveTeam(); router.replace("/"); await reload(); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return <><div className="head"><h1>{work.name}</h1><p>You’re on this team. You can enter and confirm sales, look up orders and mark returns. The owner can see what you entered.</p></div>{error && <p role="alert" className="error">{error}</p>}
    <section className="panel">{sure ? <><h2>Leave {work.name}?</h2><p>You lose access right away. To come back, you need a new invitation.</p><div className="acts" style={{ justifyContent: "flex-start" }}><button className="btn small ghost" onClick={() => setSure(false)}>Stay</button><button className="btn small" disabled={busy} onClick={leave}>Leave</button></div></>
      : <ul className="list"><li><button onClick={() => setSure(true)}><Icon name="team" />Leave this team</button></li><li><button onClick={out}><Icon name="out" />Sign out</button></li></ul>}</section><p className="soft">Signed in as {user?.email ?? user?.phone}</p></>;
}
/** Shown before anything else, so an invited person doesn't start a startup by mistake. */
export function Invited({ invites, done, out }: { invites: Studio["invites"]; done: () => Promise<unknown>; out: () => void }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), router = useRouter();
  const answer = async (id: string, yes: boolean) => { setBusy(true); setError(""); try { await api.answerInvite(id, yes); if (yes) router.replace("/orders"); await done(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <main id="main" className="gate"><span className="wordmark">Cashvapas<small>Business</small></span>{error && <p role="alert" className="error">{error}</p>}
    {invites.slice(0, 1).map((i) => <section key={i.id} style={{ display: "grid", gap: 16 }}><h1>Join {i.brandName}?</h1><p>They want you to enter sales for them. You’d see their orders, but not their money. You won’t earn cashback there while you’re on their team.</p><p>If you don’t know them, decline.</p><div className="acts" style={{ justifyContent: "flex-start" }}><button className="btn" disabled={busy} onClick={() => answer(i.id, true)}>Join</button><button className="btn ghost" disabled={busy} onClick={() => answer(i.id, false)}>Decline</button></div></section>)}
    <button className="link" onClick={out}>Sign out</button></main>;
}
