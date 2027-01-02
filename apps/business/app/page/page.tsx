import type { Metadata } from "next";
import { PageTab } from "@/components/page-tab";
export const metadata: Metadata = { title: "Your page" };
export default function Page() { return <PageTab />; }
