"use client";
import { useEffect, useState } from "react";
/** Says so when the connection drops, so an old number on screen isn't taken for a new one. */
export function Offline() {
  const [off, setOff] = useState(false);
  useEffect(() => { const look = () => setOff(!navigator.onLine); look(); addEventListener("online", look); addEventListener("offline", look); return () => { removeEventListener("online", look); removeEventListener("offline", look); }; }, []);
  return <div role="status">{off && <p className="offline">You’re offline. What you see may be out of date.</p>}</div>;
}
