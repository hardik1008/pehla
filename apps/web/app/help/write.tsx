"use client";
import { AskUs, Conversations } from "@cashvapas/web-ui/support";
import { useUser } from "@cashvapas/web-ui/user";
import Link from "next/link";
import { useRouter } from "next/navigation";
/** Anyone can read the answers. Writing needs an account, so the reply reaches the right person. */
export function Write() {
  const { user } = useUser(), router = useRouter();
  if (user === undefined) return <p aria-busy>Loading…</p>;
  if (!user) return <p><Link className="btn" href="/login?next=%2Fhelp%23write">Sign in to write to us</Link></p>;
  return <><AskUs done={(id) => router.push(`/support/${id}`)} /><h2>Your messages</h2><Conversations /></>;
}
