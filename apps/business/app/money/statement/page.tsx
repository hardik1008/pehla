import type { Metadata } from "next";
import { Statements } from "@/components/statements";
export const metadata: Metadata = { title: "Statement" };
export default function Page() { return <Statements />; }
