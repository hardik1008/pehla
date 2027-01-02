import Link from "next/link";
export default function Missing() { return <div className="panel"><h1>There’s no page here</h1><p>The link may be old.</p><Link className="btn" href="/">Go to your dashboard</Link></div>; }
