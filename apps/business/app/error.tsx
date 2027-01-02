"use client";
export default function Failed({ reset }: { reset: () => void }) { return <div className="panel"><h1>This didn’t load</h1><p>Your orders and money are safe. Check your connection and try again.</p><button className="btn" onClick={reset}>Try again</button></div>; }
