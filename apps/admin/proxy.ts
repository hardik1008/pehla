import { NextResponse, type NextRequest } from "next/server";
const dev = process.env.NODE_ENV !== "production";
/** Only scripts that carry this page view's own number may run, so text slipped into a page can't become a program. */
export function proxy(req: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64"), headers = new Headers(req.headers);
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'${dev ? " ws:" : ""}; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;
  headers.set("content-security-policy", csp); // Next reads the number from here
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", csp);
  return res;
}
export const config = { matcher: ["/((?!api/|_next/static|_next/image).*)"] };
