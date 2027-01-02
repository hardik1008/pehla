"use client";
import { Conversation } from "@cashvapas/web-ui/support";
import { useRequireUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useParams } from "next/navigation";
export default function Support() {
  const user = useRequireUser(), { id } = useParams<{ id: string }>();
  return <section className="band"><div className="column"><h1>Your message to us</h1>{user ? <Conversation id={id} /> : <p aria-busy>Loading…</p>}<p style={{ marginTop: 28 }}><Link href="/help#write">All your messages</Link></p></div></section>;
}
