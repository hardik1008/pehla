import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import { BlockList, isIP } from "node:net";
import { isProd } from "../config";

/** Fetches a link that a stranger gave us, without letting it reach anything inside our own network. */
const inside = new BlockList();
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) inside.addSubnet(a, n, "ipv4");
// Only public unicast IPv6 (2000::/3) is allowed; within it, ranges that wrap IPv4 addresses are not.
const v6 = new BlockList(); v6.addSubnet("2000::", 3, "ipv6");
const v6no = new BlockList(); for (const [a, n] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const) v6no.addSubnet(a, n, "ipv6");
export function isPublicIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !inside.check(ip, "ipv4");
  return kind === 6 && v6.check(ip, "ipv6") && !v6no.check(ip, "ipv6");
}
export class Unreachable extends Error {}
const lookup = (allowLocal: boolean) => (host: string, o: any, done: any) => dns.lookup(host, { ...o, all: true }, (e, found: any) => {
  if (e) return done(e);
  // Checked on the address we then connect to, so a name can't change its answer in between.
  const list = found as dns.LookupAddress[];
  if (!list.length || (!allowLocal && list.some((a) => !isPublicIp(a.address)))) return done(new Unreachable("That address isn’t on the public internet."));
  return o.all ? done(null, list) : done(null, list[0]!.address, list[0]!.family);
});
export type Fetched = { status: number; url: string; headers: http.IncomingHttpHeaders; body: string };
export async function safeFetch(start: string, { allowLocal = !isProd, hops = 5, maxBytes = 512 * 1024, timeoutMs = 8000 } = {}): Promise<Fetched> {
  let url = new URL(start);
  const deadline = AbortSignal.timeout(timeoutMs);
  for (let i = 0; ; i++) {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (!(url.protocol === "https:" || (allowLocal && url.protocol === "http:")) || url.username || url.password) throw new Unreachable("Use a link that starts with https://");
    if (!allowLocal && ((url.port && url.port !== "443") || (isIP(host) && !isPublicIp(host)))) throw new Unreachable("That address isn’t on the public internet.");
    const r = await new Promise<Fetched>((ok, no) => {
      const req = (url.protocol === "https:" ? https : http).get(url, { lookup: lookup(allowLocal) as any, signal: deadline, headers: { "user-agent": "CashvapasLinkCheck/1.0", accept: "text/html,*/*", "accept-encoding": "identity" } }, (res) => {
        let size = 0; const parts: Buffer[] = [];
        const end = () => ok({ status: res.statusCode ?? 0, url: url.href, headers: res.headers, body: Buffer.concat(parts).toString("utf8") });
        res.on("data", (d: Buffer) => { parts.push(d); if ((size += d.length) >= maxBytes) { end(); res.destroy(); } }).on("end", end).on("error", no);
      });
      req.on("error", (e: any) => no(e instanceof Unreachable ? e : new Unreachable(e.code === "ENOTFOUND" ? "We couldn’t find that website." : e.name === "AbortError" || e.name === "TimeoutError" ? "The website took too long to answer." : "We couldn’t connect to the website.")));
    });
    const next = r.status >= 300 && r.status < 400 && r.headers.location;
    if (!next) return r;
    if (i >= hops) throw new Unreachable("The link redirects too many times.");
    url = new URL(next, url);
  }
}
