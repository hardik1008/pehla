import type { Metadata } from "next";
import { Money } from "@/components/money";
export const metadata: Metadata = { title: "Money" };
export default function Page() { return <Money />; }
