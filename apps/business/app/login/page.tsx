import type { Metadata } from "next";
import { SignIn } from "@cashvapas/web-ui/sign-in";
export const metadata: Metadata = { title: "Sign in" };
export default function Login() {
  return <SignIn title="Sell on Cashvapas" byPhone="Sign in, or create your account. It’s the same as your shopping account if you have one." byEmail="Sign in, or create your account. Use your campus email so students can find you by campus." updates="Send me order and funds updates from Cashvapas on WhatsApp. I can stop any time.">
    <aside className="pitchside"><h2>Your first customers are on campus</h2><p>List for free and pay only when someone orders.</p><ol className="steps plan"><li><div><b>Say how you sell</b><span>In chats, in person or on a website</span></div></li><li><div><b>Choose your cashback</b><span>You set the rate and the most you’ll spend</span></div></li><li><div><b>Share your page</b><span>Customers pay you directly</span></div></li></ol></aside></SignIn>;
}
