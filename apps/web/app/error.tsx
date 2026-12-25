"use client";
export default function Failed({ reset }: { reset: () => void }) { return <section className="band"><h1>This didn’t load</h1><p>Something went wrong on our side. Your wallet and orders are safe.</p><button className="btn" onClick={reset}>Try again</button></section>; }
