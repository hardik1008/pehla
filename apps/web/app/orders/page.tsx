import type { Metadata } from "next";
import { AllOrders } from "./all";
export const metadata: Metadata = { title: "Your orders" };
export default function Page() { return <AllOrders />; }
