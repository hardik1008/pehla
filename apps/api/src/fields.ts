import { CATEGORIES } from "@cashvapas/shared";
import { z } from "zod";
import { sessionToken } from "./auth";
import { isProd } from "./config";
import { sha256 } from "./crypto";

// Checks and limits that several routes share. This file imports no routes.
export const categoryId = z.enum(CATEGORIES.map((c) => c.id) as [string, ...string[]]);
export const link = z.string().trim().max(500).refine((s) => { try { const u = new URL(s); return u.protocol === "https:" || (!isProd && u.protocol === "http:"); } catch { return false; } }, "Enter a full link that starts with https://");
export const upiId = z.string().trim().regex(/^[\w.-]{2,60}@[a-zA-Z]{2,30}$/, "Enter a UPI ID like name@bank.").toLowerCase();
// Limits follow the person, not the address: a campus shares one.
const person = (r: any) => { const t = sessionToken(r); return t ? `s:${sha256(t).toString("base64url")}` : `ip:${r.ip}`; };
export const perPerson = (max: number) => ({ config: { rateLimit: { max, timeWindow: "1 minute", keyGenerator: person } } });
