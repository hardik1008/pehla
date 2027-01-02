"use client";
import { useUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { Icon } from "./icon";
import { REST, signOut, SITE, useBusiness } from "./shell";
/** The rest of the menu, for phones. */
export function More() {
  const { s, link } = useBusiness(), { user, setUser } = useUser(), bad = link?.status !== "live";
  return <><div className="head"><h1>{s.brand.name}</h1></div><section className="panel"><ul className="list">{REST.map(([href, name, icon]) => <li key={href}><Link href={href}><Icon name={icon} />{name}{href === "/connect" && bad && <i className="dot" role="img" aria-label="needs attention" />}</Link></li>)}
      <li><a href={SITE}><Icon name="share" />Open the Cashvapas shop</a></li><li><button onClick={() => signOut(setUser)}><Icon name="out" />Sign out</button></li></ul></section><p className="soft">Signed in as {user?.email ?? user?.phone}</p></>;
}
