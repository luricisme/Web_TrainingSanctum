import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";

const PASSWORD = "correct-horse-battery";
const FALLBACK_BASE = "http://localhost:3100";
// Listed in ADMIN_EMAILS by playwright.config.ts and CI.
const ADMIN_EMAIL = "admin-e2e@example.test";

async function signedIn(
  playwright: { request: { newContext: () => Promise<APIRequestContext> } },
  base: string,
  email: string
): Promise<APIRequestContext> {
  const request = await playwright.request.newContext();
  const signUp = await request.post(`${base}/api/auth/sign-up/email`, {
    headers: { Origin: base },
    data: { email, password: PASSWORD, name: "Key Test", timezone: "UTC" },
  });
  if (signUp.ok()) return request;
  const login = await request.post(`${base}/api/auth/sign-in/email`, {
    headers: { Origin: base },
    data: { email, password: PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  return request;
}

const bearer = (key: string) => ({ headers: { Authorization: `Bearer ${key}` } });

test.describe("Personal API key", () => {
  test("create, use, replace, revoke", async ({ playwright, request, baseURL }) => {
    const base = baseURL ?? FALLBACK_BASE;
    const owner = await signedIn(playwright, base, `key-${randomUUID()}@example.test`);

    expect((await (await owner.get(`${base}/api/me/api-key`)).json()).data).toEqual({ hasKey: false });

    const first = (await (await owner.post(`${base}/api/me/api-key`)).json()).data.key as string;
    expect(first).toMatch(/^ts_/);
    expect((await (await owner.get(`${base}/api/me/api-key`)).json()).data).toEqual({ hasKey: true });
    expect((await request.get(`${base}/api/classes`, bearer(first))).status()).toBe(200);
    expect((await request.get(`${base}/api/classes`, bearer(`${first}x`))).status()).toBe(401);

    // A key cannot manage keys.
    expect((await request.post(`${base}/api/me/api-key`, bearer(first))).status()).toBe(403);

    const second = (await (await owner.post(`${base}/api/me/api-key`)).json()).data.key as string;
    expect((await request.get(`${base}/api/classes`, bearer(first))).status()).toBe(401);
    expect((await request.get(`${base}/api/classes`, bearer(second))).status()).toBe(200);

    expect((await owner.delete(`${base}/api/me/api-key`)).ok()).toBeTruthy();
    expect((await request.get(`${base}/api/classes`, bearer(second))).status()).toBe(401);
    await owner.dispose();
  });

  test("an admin's key never grants admin", async ({ playwright, request, baseURL }) => {
    const base = baseURL ?? FALLBACK_BASE;
    const admin = await signedIn(playwright, base, ADMIN_EMAIL);
    const key = (await (await admin.post(`${base}/api/me/api-key`)).json()).data.key as string;
    expect((await request.get(`${base}/api/admin/me`, bearer(key))).status()).toBe(403);
    await admin.delete(`${base}/api/me/api-key`);
    await admin.dispose();
  });
});
