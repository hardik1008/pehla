import type { Metadata } from "next";
import { Pile } from "@/components/pile";
import { SignIn } from "@cashvapas/web-ui/sign-in";
export const metadata: Metadata = { title: "Sign in" };
export default function Login() {
  return <SignIn byPhone="New here? This creates your account too." byEmail="Use your campus email to get the higher campus rates. We only use it to check your campus, and startups never see it." updates="Send me cashback, withdrawal and drop updates from Cashvapas on WhatsApp. I can stop any time.">
    <Pile /></SignIn>;
}
