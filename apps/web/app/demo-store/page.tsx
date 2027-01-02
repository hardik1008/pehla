import { notFound } from "next/navigation";
import { environment } from "@cashvapas/web-ui/environment";
import { Buy } from "./buy";
/** A stand-in for a startup's own store, so the whole loop can be tried in development and staging. */
export default async function DemoStore({ searchParams }: { searchParams: Promise<{ shop?: string; price?: string; cashvapas_click?: string }> }) {
  if (environment() === "production") notFound();
  const s = await searchParams;
  return <section className="band"><h1>Sample store: {s.shop}</h1><p>This stands in for the startup’s own website. No money changes hands here.</p><Buy clickId={s.cashvapas_click} price={Number(s.price) || 999} /></section>;
}
