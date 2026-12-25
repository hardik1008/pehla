import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { api } from "./api";
export const passkeysWork = () => browserSupportsWebAuthn();
/** The browser's own errors are technical, and closing the prompt isn't a fault. */
async function ask<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) {
    throw new Error((e as any)?.name === "InvalidStateError" ? "This device already has a passkey for your account." : "No passkey was used. Try again, or use a code.");
  }
}
export async function passkeySignIn() { const o = await api.passkeyOptions(), r = await ask(() => startAuthentication({ optionsJSON: o.options })); return (await api.passkeyLogin(o.challengeId, r)).user; }
export async function passkeyConfirm() { const o = await api.passkeyOptions(), r = await ask(() => startAuthentication({ optionsJSON: o.options })); await api.confirmPasskey(o.challengeId, r); }
export async function passkeyAdd() { const o = await api.passkeyAddOptions(), r = await ask(() => startRegistration({ optionsJSON: o.options })); await api.addPasskey(o.challengeId, r); }
