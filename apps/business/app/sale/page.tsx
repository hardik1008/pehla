import type { Metadata } from "next";
import { NewSale } from "@/components/sale";
export const metadata: Metadata = { title: "New sale" };
export default function Page() { return <NewSale />; }
