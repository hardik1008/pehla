import type { Metadata } from "next";
import { Approve } from "./approve";
export const metadata: Metadata = { title: "Check your bill", robots: { index: false }, referrer: "no-referrer" };
/** What the code on a seller's screen opens. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) { return <Approve token={(await params).token} />; }
