import type { Metadata } from "next";
import { Conversation } from "@cashvapas/web-ui/support";
import Link from "next/link";
export const metadata: Metadata = { title: "Your message" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <><div className="head"><h1>Your message to us</h1><Link href="/help">Help</Link></div><section className="panel"><Conversation id={(await params).id} /></section></>; }
