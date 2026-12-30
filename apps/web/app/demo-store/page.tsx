import { notFound } from "next/navigation";
import { Buy } from "./buy";
/** A stand-in for a startup's own store, so the whole loop can be tried in development. */
export default async function DemoStore({ searchParams }: { searchParams: Promise<{ shop?: string; price?: string; cashvapas_click?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const s = await searchParams;
  return <section className="band"><h1>Sample store: {s.shop}</h1><p>This stands in for the startup’s own website. It exists only in development.</p><Buy clickId={s.cashvapas_click} price={Number(s.price) || 999} /></section>;
}
