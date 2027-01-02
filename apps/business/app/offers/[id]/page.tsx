import type { Metadata } from "next";
import { EditOffer } from "@/components/forms";
export const metadata: Metadata = { title: "Change offer" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <EditOffer id={(await params).id} />; }
