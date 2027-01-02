import type { Metadata } from "next";
import { Poster } from "@/components/places";
export const metadata: Metadata = { title: "Print a QR code" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <Poster id={(await params).id} />; }
