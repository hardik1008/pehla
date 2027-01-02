import type { Metadata } from "next";
import { ConnectStore } from "@/components/connect";
export const metadata: Metadata = { title: "How you take orders" };
export default function Page() { return <ConnectStore />; }
