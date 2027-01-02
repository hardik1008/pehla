import type { Metadata } from "next";
import { Offers } from "@/components/offers";
export const metadata: Metadata = { title: "Offers" };
export default function Page() { return <Offers />; }
