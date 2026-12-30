"use client";
import type { Brand } from "@cashvapas/shared";
import { useState } from "react";
import { imageUrl, Label } from "@/components/ui";
export function Shots({ brand: b }: { brand: Brand }) {
  const [at, setAt] = useState(0);
  if (!b.photos.length) return <Label category={b.category} index={b.palette} className="photo" />;
  return <div className="shots"><img className="photo" src={imageUrl(b.photos[at] ?? b.photos[0]!)} alt={`${b.name}: ${b.tagline}`} width={1400} height={1400} fetchPriority="high" />
    {b.photos.length > 1 && <div className="thumbs">{b.photos.map((id, i) => <button key={id} type="button" aria-pressed={i === at} aria-label={`Photo ${i + 1}`} onClick={() => setAt(i)}><img className="photo" src={imageUrl(id, true)} alt="" /></button>)}</div>}</div>;
}
