"use client";
import type { Review, StudioBrand } from "@cashvapas/shared";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { imageUrl, Star } from "@/components/ui";
import { Copy, Switch } from "@cashvapas/web-ui/form";
import { api } from "@cashvapas/web-ui/api";
export function PageTab({ b, reload }: { b: StudioBrand; reload: () => Promise<unknown> }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [reviews, setReviews] = useState<Review[]>([]), [at, setAt] = useState<string>(), [reply, setReply] = useState("");
  const load = useCallback(() => { api.brand(b.slug).then((d) => setReviews(d.reviews), () => {}); }, [b.slug]);
  useEffect(load, [load]);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setError(""); try { await f(); await reload(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const url = `${location.origin}/b/${b.slug}/traction`;
  return <>{error && <p role="alert" className="error">{error}</p>}
    <div className="split"><h2>Photos</h2><label className="btn" style={{ position: "relative", overflow: "hidden" }}>{busy ? "Uploading…" : "Add photos"}<input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr" disabled={busy} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; run(async () => { for (const f of files) await api.addPhoto(f); }); }} /></label></div>
    <p>Square photos of the product work best. The first one is what shoppers see in the list.</p>
    {b.photos.length > 0 && <ul className="album">{b.photos.map((id, i) => <li key={id}><img className="photo" src={imageUrl(id, true)} alt={`Photo ${i + 1}`} /><div className="split">{i ? <button className="link" disabled={busy} onClick={() => run(() => api.arrangePhotos([id, ...b.photos.filter((p) => p !== id)]))}>Use first</button> : <span className="soft">Main photo</span>}<button className="link" disabled={busy} onClick={() => run(() => api.arrangePhotos(b.photos.filter((p) => p !== id), id))}>Remove</button></div></li>)}</ul>}
    <h2 style={{ marginTop: 48 }}>Numbers you can show investors</h2><p style={{ marginBottom: 14 }}>A page with your orders, buyers and repeat rate from Cashvapas. We count them, so people can trust them.</p>
    <Switch name="Share my numbers" about="Anyone with the link can see them" on={b.traction} onChange={() => run(() => api.shareTraction(!b.traction))} />{b.traction && <><Copy label="Link to your numbers" value={url} /><p><Link href={`/b/${b.slug}/traction`} className="link">See the page</Link></p></>}
    <h2 style={{ marginTop: 48 }}>Reviews</h2>{reviews.length ? <ul className="reviews">{reviews.map((r) => <li key={r.id}><div className="split"><span className="stars" role="img" aria-label={`${r.rating} out of 5`}>{Array.from({ length: r.rating }, (_, i) => <Star key={i} size={18} />)}</span><span className="soft">Customer {r.number}</span></div>{r.body && <p>{r.body}</p>}{r.reply ? <p className="reply">{r.reply}</p> : at === r.id ? <form className="report" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.replyReview(r.id, reply); setAt(undefined); setReply(""); setReviews((l) => l.map((x) => x.id === r.id ? { ...x, reply } : x)); }); }}><label htmlFor="reply">Your reply, shown to everyone</label><textarea id="reply" autoFocus required rows={2} maxLength={500} value={reply} onChange={(e) => setReply(e.target.value)} /><div className="acts"><button className="btn small" disabled={busy}>Post reply</button></div></form> : <button className="link" onClick={() => setAt(r.id)}>Reply</button>}</li>)}</ul> : <p>Buyers can review you after they order.</p>}</>;
}
