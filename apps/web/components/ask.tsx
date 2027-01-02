"use client";
import type { TicketTopic } from "@cashvapas/shared";
import { AskUs } from "@cashvapas/web-ui/support";
import { useRouter } from "next/navigation";
import { useState } from "react";
/** Help beside the thing it's about. Nobody has to copy an order number. */
export function Ask({ topic, label = "Get help with this", ...about }: { topic: TicketTopic; label?: string; conversionId?: string; orderId?: string; payoutId?: string }) {
  const [open, setOpen] = useState(false), router = useRouter();
  return open ? <div className="askbox"><AskUs topic={topic} about={about} done={(id) => router.push(`/support/${id}`)} /><button className="link" onClick={() => setOpen(false)}>Never mind</button></div> : <button className="link" onClick={() => setOpen(true)}>{label}</button>;
}
