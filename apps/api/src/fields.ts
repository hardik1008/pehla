import { CATEGORIES } from "@cashvapas/shared";
import { z } from "zod";
import { sessionToken } from "./auth";
import { isProd } from "./config";
import { sha256 } from "./crypto";

// Checks and limits that several routes share. This file imports no routes.
export const categoryId = z.enum(CATEGORIES.map((c) => c.id) as [string, ...string[]]);
export const link = z.string().trim().max(500).refine((s) => { try { const u = new URL(s); return u.protocol === "https:" || (!isProd && u.protocol === "http:"); } catch { return false; } }, "Enter a full link that starts with https://");
export const upiId = z.string().trim().regex(/^[\w.-]{2,60}@[a-zA-Z]{2,30}$/, "Enter a UPI ID like name@bank.").toLowerCase();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter times like 09:00.");
/** Monday to Sunday. Null is closed. Closing before opening means past midnight. */
export const Hours = z.array(z.tuple([time, time]).refine(([a, b]) => a !== b, "Opening and closing times can’t be the same.").nullable()).length(7).nullable();
// Limits follow the person, not the address: a campus shares one.
const person = (r: any) => { const t = sessionToken(r); return t ? `s:${sha256(t).toString("base64url")}` : `ip:${r.ip}`; };
export const perPerson = (max: number) => ({ config: { rateLimit: { max, timeWindow: "1 minute", keyGenerator: person } } });
