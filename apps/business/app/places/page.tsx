import type { Metadata } from "next";
import { Places } from "@/components/places";
export const metadata: Metadata = { title: "QR codes" };
export default function Page() { return <Places />; }
