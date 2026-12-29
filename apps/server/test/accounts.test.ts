import { expect, test, vi } from "vitest";
import { Attempts } from "../src/accounts/attempts.ts";
import { deviceOf, findSession } from "../src/accounts/sessions.ts";
import { users } from "../src/db/schema.ts";
import { PASSWORD, startServer } from "./helpers.ts";

const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0";

const signIn = (server: Awaited<ReturnType<typeof startServer>>, body: object, headers = {}) =>
  server.as(null).inject({ method: "POST", url: "/api/session", payload: body, headers });

test("without an account, the first thing is to make one, and it administers", async () => {
  const server = await startServer({ account: null });
  expect(await server.get("/session")).toEqual({ state: "setup", needsCode: false });
  expect(await server.request("GET", "/works")).toEqual({ status: 401, body: { error: "account.required" } });

  const short = await server.request("POST", "/setup", { name: "Inés", password: "corta" });
  expect(short).toEqual({ status: 400, body: { error: "request.invalid" } });
  const made = await server.app.inject({
    method: "POST",
    url: "/api/setup",
    payload: { name: " Inés ", password: PASSWORD },
  });
  expect(made.statusCode).toBe(200);
  const [cookie] = made.cookies;
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/api" });

  const headers = { cookie: `${cookie!.name}=${cookie!.value}` };
  const state = (await server.app.inject({ url: "/api/session", headers })).json();
  expect(state).toMatchObject({ state: "signedIn", account: { name: "Inés", role: "admin" } });
  expect((await server.app.inject({ url: "/api/works", headers })).statusCode).toBe(200);

  const again = await server.request("POST", "/setup", { name: "Otra", password: PASSWORD });
  expect(again).toEqual({ status: 409, body: { error: "account.alreadySetUp" } });
  expect(await server.get("/session")).toEqual({ state: "signedOut" });
});

test("what was read before there were accounts belongs to the first one", async () => {
  const server = await startServer({ account: null });
  server.db.insert(users).values({ id: "before", name: "local", createdAt: new Date() }).run();
  expect(await server.get("/session")).toMatchObject({ state: "setup" });
  const { body } = await server.request("POST", "/setup", { name: "Inés", password: PASSWORD });
  expect(body).toMatchObject({ id: "before", name: "Inés", role: "admin" });
});

test("from another device, the first account needs the code of the server", async () => {
  const server = await startServer({ account: null, setupCode: "ABCD-1234" });
  const elsewhere = [
    { remoteAddress: "192.168.1.20", headers: { host: "192.168.1.5:4300" } },
    { headers: { host: "novels.example" } },
    { headers: { "x-forwarded-for": "203.0.113.9" } },
  ];
  for (const from of elsewhere) {
    const state = await server.app.inject({ url: "/api/session", ...from });
    expect(state.json()).toEqual({ state: "setup", needsCode: true });
    const without = await server.app.inject({
      method: "POST",
      url: "/api/setup",
      payload: { name: "Inés", password: PASSWORD },
      ...from,
    });
    expect(without.json()).toEqual({ error: "account.wrongCode" });
  }
  const payload = { name: "Inés", password: PASSWORD, code: "abcd1234" };
  const made = await server.app.inject({ method: "POST", url: "/api/setup", payload, ...elsewhere[0] });
  expect(made.statusCode).toBe(200);
});

test("the code of the server cannot be guessed by trying", async () => {
  const server = await startServer({ account: null, setupCode: "ABCD-1234" });
  const attempt = (code: string) =>
    server.app.inject({
      method: "POST",
      url: "/api/setup",
      payload: { name: "Inés", password: PASSWORD, code },
      remoteAddress: "192.168.1.20",
    });
  for (let time = 0; time < 6; time++) expect((await attempt("no")).statusCode).toBe(401);
  expect((await attempt("ABCD-1234")).json()).toEqual({ error: "account.tooManyAttempts" });
});

test("coming in and going out", async () => {
  const server = await startServer();
  const wrong = await signIn(server, { name: "Inés", password: "otra" });
  expect([wrong.statusCode, wrong.json()]).toEqual([401, { error: "account.wrong" }]);
  const nobody = await signIn(server, { name: "Nadie", password: PASSWORD });
  expect(nobody.json()).toEqual({ error: "account.wrong" });

  const good = await signIn(server, { name: "INÉS ", password: PASSWORD, keep: true });
  expect(good.json()).toMatchObject({ name: "Inés", role: "admin" });
  const [cookie] = good.cookies;
  expect(cookie!.maxAge).toBeGreaterThan(30 * 86_400);
  const headers = { cookie: `${cookie!.name}=${cookie!.value}` };
  expect((await server.app.inject({ url: "/api/works", headers })).statusCode).toBe(200);

  const out = await server.app.inject({ method: "DELETE", url: "/api/session", headers });
  expect(out.statusCode).toBe(204);
  expect(out.cookies[0]).toMatchObject({ name: cookie!.name, value: "" });
  expect((await server.app.inject({ url: "/api/works", headers })).statusCode).toBe(401);
});

test("without staying, the browser forgets the session on closing", async () => {
  const server = await startServer();
  const { cookies } = await signIn(server, { name: "Inés", password: PASSWORD });
  expect(cookies[0]).not.toHaveProperty("maxAge");
  expect(cookies[0]).not.toHaveProperty("expires");
});

test("a session ends when it is not used, and lasts while it is", async () => {
  const server = await startServer();
  const token = server.cookie!.split("=")[1]!;
  const days = (count: number) => new Date(Date.now() + count * 86_400_000);
  expect(findSession(server.db, token, days(80))).toMatchObject({ renew: true });
  expect(findSession(server.db, token, days(160))).toMatchObject({ renew: true });
  expect(findSession(server.db, token, days(260))).toBeNull();
});

test("after several wrong passwords one has to wait", async () => {
  const server = await startServer();
  for (let time = 0; time < 6; time++)
    expect((await signIn(server, { name: "Inés", password: "no" })).statusCode).toBe(401);
  const blocked = await signIn(server, { name: "Inés", password: PASSWORD });
  expect([blocked.statusCode, blocked.json()]).toEqual([429, { error: "account.tooManyAttempts" }]);
});

test("attempts are counted by address and name, and forgotten after a while", () => {
  const attempts = new Attempts();
  for (let time = 0; time < 5; time++) attempts.start("a", "inés", 0);
  attempts.start("a", "inés", 0).succeed();
  for (let time = 0; time < 6; time++) attempts.start("a", "inés", 0);
  expect(() => attempts.start("a", "inés", 0)).toThrow("account.tooManyAttempts");
  expect(() => attempts.start("b", "inés", 0)).not.toThrow();
  expect(() => attempts.start("a", "teo", 0)).not.toThrow();
  expect(() => attempts.start("a", "inés", 16 * 60_000)).not.toThrow();
  // Many names from the same place.
  for (let time = 0; time < 39; time++) attempts.start("a", `name ${time}`, 16 * 60_000);
  expect(() => attempts.start("a", "one more", 16 * 60_000)).toThrow("account.tooManyAttempts");
});

test("the account shows its devices, and can close them", async () => {
  const server = await startServer();
  const headers = { "user-agent": FIREFOX };
  const other = (await signIn(server, { name: "Inés", password: PASSWORD }, headers)).cookies[0]!;
  const account = await server.get("/me/account");
  expect(account).toMatchObject({ name: "Inés", role: "admin" });
  expect(account.sessions).toMatchObject([
    { current: true },
    { current: false, device: { type: "computer", browser: "Firefox" } },
  ]);
  const teo = await server.addPerson("Teo");
  const [, session] = account.sessions;
  expect((await teo.request("DELETE", `/me/sessions/${session.id}`)).status).toBe(404);
  expect((await server.request("DELETE", `/me/sessions/${session.id}`)).status).toBe(204);
  const cookie = `${other.name}=${other.value}`;
  expect((await server.app.inject({ url: "/api/works", headers: { cookie } })).statusCode).toBe(401);

  await signIn(server, { name: "Inés", password: PASSWORD });
  expect((await server.request("DELETE", "/me/sessions")).status).toBe(204);
  expect((await server.get("/me/account")).sessions).toHaveLength(1);
  expect((await teo.request("GET", "/works")).status).toBe(200);
});

test("changing the password closes the other devices", async () => {
  const server = await startServer();
  const other = server.as(server.userId);
  const next = "otra clave larga";
  const wrong = await server.request("PUT", "/me/password", { current: "no", next });
  expect(wrong).toEqual({ status: 401, body: { error: "account.wrong" } });
  expect((await server.request("PUT", "/me/password", { current: PASSWORD, next })).status).toBe(204);
  expect((await server.request("GET", "/works")).status).toBe(200);
  expect((await other.request("GET", "/works")).status).toBe(401);
  expect((await signIn(server, { name: "Inés", password: PASSWORD })).statusCode).toBe(401);
  expect((await signIn(server, { name: "Inés", password: next })).statusCode).toBe(200);
});

test("a name is changed, but not for the one of somebody else", async () => {
  const server = await startServer();
  await server.addPerson("Teo");
  const taken = await server.request("PATCH", "/me/account", { name: "teo" });
  expect(taken).toEqual({ status: 409, body: { error: "account.nameTaken" } });
  expect((await server.request("PATCH", "/me/account", { name: "INÉS V." })).status).toBe(204);
  expect((await server.get("/session")).account.name).toBe("INÉS V.");
});

test("deleting the account needs the password, and somebody has to be left administering", async () => {
  const server = await startServer();
  const last = await server.request("DELETE", "/me/account", { password: PASSWORD });
  expect(last).toEqual({ status: 409, body: { error: "account.lastAdmin" } });
  const teo = await server.addPerson("Teo");
  expect((await teo.request("DELETE", "/me/account", { password: "no" })).status).toBe(401);
  expect((await teo.request("DELETE", "/me/account", { password: PASSWORD })).status).toBe(204);
  expect((await teo.request("GET", "/works")).status).toBe(401);
  expect(await server.get("/admin/people")).toHaveLength(1);
});

test("an invitation makes one account, with what was decided", async () => {
  const server = await startServer();
  const permissions = { role: "child", maxAge: 9, libraryIds: ["main", "gone"] };
  const { body: invitation } = await server.request("POST", "/admin/invitations", permissions);
  expect(await server.get("/admin/invitations")).toEqual([invitation]);
  const someone = server.as(null);
  const link = `/invitations/${invitation.token}`;
  expect(await someone.get(link)).toEqual({ person: null });
  expect((await someone.request("POST", link, { password: PASSWORD })).status).toBe(400);
  const taken = await someone.request("POST", link, { name: "inés", password: PASSWORD });
  expect(taken.body).toEqual({ error: "account.nameTaken" });
  const made = await someone.request("POST", link, { name: "Lía", password: PASSWORD });
  expect(made).toMatchObject({ status: 200, body: { name: "Lía", role: "child" } });
  expect((await someone.request("GET", link)).status).toBe(404);
  expect(await server.get("/admin/people")).toMatchObject([
    { name: "Inés", role: "admin" },
    { name: "Lía", role: "child", maxAge: 9, libraryIds: ["main"] },
  ]);
});

test("an invitation can be cancelled, and expires", async () => {
  const server = await startServer();
  const permissions = { role: "reader", maxAge: null, libraryIds: ["main"] };
  const { body: first } = await server.request("POST", "/admin/invitations", permissions);
  expect((await server.request("DELETE", `/admin/invitations/${first.id}`)).status).toBe(204);
  expect((await server.request("GET", `/invitations/${first.token}`)).status).toBe(404);
  const { body: second } = await server.request("POST", "/admin/invitations", permissions);
  vi.useFakeTimers({ now: Date.now() + 8 * 86_400_000, toFake: ["Date"] });
  try {
    expect((await server.as(null).request("GET", `/invitations/${second.token}`)).status).toBe(404);
  } finally {
    vi.useRealTimers();
  }
});

test("whoever forgot the password gets a link for another", async () => {
  const server = await startServer();
  const teo = await server.addPerson("Teo");
  const { body: link } = await server.request("POST", `/admin/people/${teo.userId}/password`);
  expect(link).toMatchObject({ person: "Teo" });
  expect((await teo.request("GET", "/works")).status).toBe(200);
  const next = "la que no olvido";
  const used = await server.as(null).request("POST", `/invitations/${link.token}`, { password: next });
  expect(used).toMatchObject({ status: 200, body: { id: teo.userId, name: "Teo" } });
  expect((await teo.request("GET", "/works")).status).toBe(401);
  expect((await signIn(server, { name: "Teo", password: next })).statusCode).toBe(200);
});

test("permissions change at once, and the last one who administers keeps them", async () => {
  const server = await startServer();
  const teo = await server.addPerson("Teo");
  const path = `/admin/people/${teo.userId}`;
  expect((await teo.request("GET", "/admin/people")).body).toEqual({ error: "account.forbidden" });
  const admin = { role: "admin", maxAge: null, libraryIds: [] };
  expect((await server.request("PUT", path, admin)).status).toBe(204);
  expect((await teo.request("GET", "/admin/people")).status).toBe(200);
  const reader = { ...admin, role: "reader" };
  expect((await teo.request("PUT", `/admin/people/${server.userId}`, reader)).status).toBe(204);
  const last = await teo.request("PUT", path, reader);
  expect(last.body).toEqual({ error: "account.lastAdmin" });
  expect((await teo.request("DELETE", `/admin/people/${server.userId}`)).status).toBe(204);
  expect((await server.request("GET", "/works")).status).toBe(401);
});

test("the account of development is only made where there is none", async () => {
  const account = { name: "admin", password: "admin" };
  const { dataDir, close } = await startServer({ account });
  await close();
  const again = await startServer({ dataDir, account: { name: "other", password: "other" } });
  expect(await again.get("/admin/people")).toMatchObject([{ name: "admin" }]);
  expect((await signIn(again, account)).statusCode).toBe(200);
});

test("devices are told by what the browser says", () => {
  expect(deviceOf(FIREFOX)).toEqual({ type: "computer", browser: "Firefox" });
  const webkit = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
  const iphone = `Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) ${webkit} Version/19.0 Mobile/15E148 Safari/604.1`;
  expect(deviceOf(iphone)).toEqual({ type: "phone", browser: "Safari" });
  const chrome = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
  expect(deviceOf(`Mozilla/5.0 (Linux; Android 16) ${chrome}`)).toEqual({
    type: "tablet",
    browser: "Chrome",
  });
  expect(deviceOf(`Mozilla/5.0 (Windows NT 10.0) ${chrome} Edg/143.0`)).toEqual({
    type: "computer",
    browser: "Edge",
  });
  expect(deviceOf(undefined)).toEqual({ type: "computer", browser: null });
});

test("behind a proxy that gives HTTPS, the session only travels over it", async () => {
  const proxied = {
    host: "127.0.0.1:4300",
    "x-forwarded-for": "203.0.113.7",
    "x-forwarded-proto": "https",
    "x-forwarded-host": "read.example.com",
  };
  const body = { name: "Inés", password: PASSWORD, keep: true };
  const trusting = await startServer({ trustProxy: true });
  // An old browser only says where it comes from.
  const ownPage = { ...proxied, origin: "https://read.example.com" };
  const [cookie] = (await signIn(trusting, body, ownPage)).cookies;
  expect(cookie).toMatchObject({ secure: true, httpOnly: true });
  const elsewhere = { ...proxied, origin: "https://other.example.com" };
  expect((await signIn(trusting, body, elsewhere)).statusCode).toBe(403);

  // Without saying so in its settings, nobody is believed.
  const plain = await startServer();
  const [open] = (await signIn(plain, body, { ...proxied, "sec-fetch-site": "same-origin" })).cookies;
  expect(open?.secure).toBeUndefined();
});
