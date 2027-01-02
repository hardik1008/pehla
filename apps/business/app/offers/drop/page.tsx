import type { Metadata } from "next";
import { NewDrop } from "@/components/forms";
export const metadata: Metadata = { title: "New drop" };
export default function Page() { return <NewDrop />; }
