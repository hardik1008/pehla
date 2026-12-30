import type { MetadataRoute } from "next";
/** Lets the team add the admin app to a phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Cashvapas admin", short_name: "Cashvapas admin", start_url: "/", display: "standalone", background_color: "#1c1312", theme_color: "#1c1312", icons: [{ src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }] };
}
