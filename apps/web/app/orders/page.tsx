import type { Metadata } from "next";
import { StallOrders } from "@/components/stall";
export const metadata: Metadata = { title: "Stall orders" };
export default function Page() { return <StallOrders />; }
