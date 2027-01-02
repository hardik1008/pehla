export default function robots() { return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin", "/wallet", "/studio", "/login", "/updates", "/orders", "/at/"] } }; }
