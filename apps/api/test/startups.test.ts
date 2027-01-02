import { afterAll, beforeAll, expect, test } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app";
import { pool, q } from "../src/db";
import { deliverInApp } from "../src/events";
import { migrate } from "../src/migrate";

let app: FastifyInstance, admin: Me, n = 0;
type Me = Awaited<ReturnType<typeof login>>;
async function login(email = `f${++n}@mail.example`) {
  const remoteAddress = `10.8.0.${++n}`, ask = (url: string, payload: object) => app.inject({ method: "POST", url, payload, remoteAddress, headers: { "x-client": "mobile" } });
  const c = (await ask("/v1/auth/code", { email })).json(), r = (await ask("/v1/auth/verify", { challengeId: c.challengeId, code: c.devCode })).json();
  return { user: r.user, call: (method: any, url: string, payload?: any) => app.inject({ method, url, payload, remoteAddress, headers: { authorization: `Bearer ${r.token}` } }) };
}
beforeAll(async () => {
  if (!/test/.test(process.env.DATABASE_URL!)) throw new Error("refusing to wipe a database without 'test' in its name");
  await pool.query("drop schema public cascade; create schema public"); await migrate();
  app = await buildApp(); admin = await login("admin@campus.example");
});
afterAll(async () => { await app.close(); await pool.end(); });

const startup = (email: string, more: any = {}) => ({ email, brand: { name: "Chai Cart", tagline: "Hot chai by the library", category: "food", palette: 1, websiteUrl: "https://wa.me/919876543210", ...more.brand },
  offer: { title: "Cashback on every order", landingUrl: "https://wa.me/919876543210", publicBps: 1000, memberBps: 1500, sharerBps: 500, orderCapPaise: 5000_00, holdDays: 0, budgetPaise: 10_000_00, ...more.offer }, funds: more.funds });
const add = (email: string, more?: any, as = admin) => as.call("POST", "/v1/admin/startups", startup(email, more));
const inShop = async (slug: string) => (await app.inject("/v1/offers")).json().items.some((o: any) => o.brand.slug === slug);
const counts = async () => (await q(pool, "select (select count(*) from users) users, (select count(*) from brands) brands, (select count(*) from offers) offers, (select count(*) from entries) entries, (select count(*) from events) events, (select count(*) from audit_log) log"))[0];
const sound = async () => {
  expect((await q(pool, "select coalesce(sum(amount_paise),0)::bigint s from entries"))[0].s).toBe(0);
  expect(await q(pool, "select a.id from accounts a left join entries e on e.account_id = a.id where a.kind = 'brand_funds' group by a.id having a.balance_paise <> coalesce(sum(e.amount_paise),0)")).toEqual([]);
};

test("a founder signs in to a startup the team added, connects it, and it appears in the shop", async () => {
  const r = await add(" Asha@Mail.Example ", { funds: { amountPaise: 5000_00, reference: "utr 1001" } });
  expect(r.statusCode).toBe(200);
  const { id, slug } = r.json();
  expect(slug).toBe("chai-cart"); expect(await inShop(slug)).toBe(false);

  const asha = await login("asha@mail.example"), s = (await asha.call("GET", "/v1/studio")).json();
  expect(s.brand).toMatchObject({ id, status: "approved", fundsPaise: 5000_00 }); expect(s.offers).toMatchObject([{ status: "live", publicBps: 1000 }]);
  await deliverInApp();
  expect(JSON.stringify((await asha.call("GET", "/v1/notifications")).json())).toContain("Chai Cart is on Cashvapas");

  expect((await asha.call("POST", "/v1/studio/connect", { method: "manual", settings: { channel: "whatsapp", handle: "9876543210" } })).statusCode).toBe(200);
  expect(await inShop(slug)).toBe(false);
  const t = (await asha.call("POST", "/v1/studio/connect/test", {})).json();
  expect((await asha.call("POST", "/v1/studio/orders", { code: t.code, amountPaise: 100_00 })).json()).toEqual({ status: "test" });
  expect(await inShop(slug)).toBe(true);
  await sound();
});

test("a startup without funds stays hidden until money is added", async () => {
  const { id, slug } = (await add("noor@mail.example", { brand: { name: "Noor Prints" } })).json(), noor = await login("noor@mail.example");
  await noor.call("POST", "/v1/studio/connect", { method: "manual", settings: { channel: "instagram", handle: "noor.prints" } });
  await noor.call("POST", "/v1/studio/orders", { code: (await noor.call("POST", "/v1/studio/connect/test", {})).json().code, amountPaise: 100_00 });
  expect(await inShop(slug)).toBe(false);
  await admin.call("POST", `/v1/admin/brands/${id}/funds`, { amountPaise: 1000_00, reference: "UTR1002" });
  expect(await inShop(slug)).toBe(true);
});

test("adding the same founder twice, even at once, makes one startup and credits money once", async () => {
  const rs = await Promise.all([1, 2, 3, 4].map((i) => add("twice@mail.example", { brand: { name: "Twice" }, funds: { amountPaise: 700_00, reference: `UTR200${i}` } })));
  expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409]);
  expect((await q(pool, "select a.balance_paise b from brands x join users u on u.id = x.owner_id join accounts a on a.owner_id = x.id and a.kind = 'brand_funds' where u.email = 'twice@mail.example'"))).toEqual([{ b: 700_00 }]);
  await sound();
});

test("when anything is wrong, nothing is left behind", async () => {
  const before = await counts();
  for (const [more, status] of [[{ funds: { amountPaise: 100_00, reference: "UTR-1001".replace("-", " ") } }, 409], [{ offer: { memberBps: 500 } }, 400], [{ offer: { memberBps: 7000, sharerBps: 3000 } }, 400], [{ brand: { websiteUrl: "javascript:alert(1)" } }, 400], [{ funds: { amountPaise: -5, reference: "UTR9" } }, 400]] as const)
    expect((await add("nobody@mail.example", more)).statusCode).toBe(status);
  expect((await add("not an email")).statusCode).toBe(400);
  expect(await counts()).toEqual(before);
});

test("it never takes over an account, a blocked person or a startup, and only the team can do it", async () => {
  const kabir = await login("kabir@mail.example"), first = (await add("kabir@mail.example", { brand: { name: "Kabir Tees" } })).json();
  expect((await kabir.call("GET", "/v1/studio")).json().brand.id).toBe(first.id);
  expect((await kabir.call("GET", "/v1/me")).json().user.id).toBe(kabir.user.id);
  expect((await add("kabir@mail.example")).json().code).toBe("exists");
  const bad = await login("bad@mail.example"); await pool.query("update users set blocked_at = now() where id = $1", [bad.user.id]);
  expect((await add("bad@mail.example")).json().code).toBe("blocked");
  expect((await add("else@mail.example", {}, kabir)).statusCode).toBe(403);
  expect((await app.inject({ method: "POST", url: "/v1/admin/startups", payload: startup("else@mail.example") })).statusCode).toBe(401);
  expect(await q(pool, "select 1 from users where email = 'else@mail.example'")).toEqual([]);
});

test("money needs a fresh sign-in, and a repeated name gets its own address", async () => {
  await pool.query("update sessions set confirmed_at = now() - interval '1 hour' where user_id = $1", [admin.user.id]);
  expect((await add("late@mail.example", { funds: { amountPaise: 100_00, reference: "UTR3001" } })).json().code).toBe("confirm_identity");
  const r = (await add("late@mail.example")).json();
  expect(r.slug).toMatch(/^chai-cart-/);
});
