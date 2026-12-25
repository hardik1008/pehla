import Link from "next/link";
export default function NotFound() { return <section className="band"><h1>That page isn’t here</h1><p>The startup may have moved on, or the link has a typo.</p><Link href="/" className="btn">See what’s selling</Link></section>; }
