import { environment } from "@cashvapas/web-ui/environment";
/** Only the real site belongs in search results. */
export default function robots() { return environment() !== "production" ? { rules: { userAgent: "*", disallow: "/" } } : { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin", "/wallet", "/studio", "/login", "/updates", "/orders", "/at/"] } }; }
