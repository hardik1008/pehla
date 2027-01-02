import type { Metadata } from "next";
import { Bill } from "./bill";
export const metadata: Metadata = { title: "Cashback at this stall", robots: { index: false } };
/** What a printed QR code opens. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) { return <Bill code={(await params).code.toUpperCase()} />; }
