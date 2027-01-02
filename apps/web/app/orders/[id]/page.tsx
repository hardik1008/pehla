import type { Metadata } from "next";
import { StallOrder } from "./order";
export const metadata: Metadata = { title: "Your order" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <StallOrder id={(await params).id} />; }
