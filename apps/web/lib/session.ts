/**
 * Session guard for Route Handlers (spec-1-3, architecture spine "Auth").
 *
 * Every non-auth Route Handler calls this first. Returns `{ session }` for a
 * valid session cookie, or `{ response }` — a `401` in the standard error
 * envelope — which the handler returns as-is.
 */
import { createHash } from "node:crypto";
import { cache } from "react";
import { headers } from "next/headers";
import { prisma } from "@training-sanctum/db";
import { auth } from "@/lib/auth";
import { fail } from "@/lib/api-response";
import type { ErrorEnvelope } from "@training-sanctum/domain";

type Session = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;

export type SessionResult =
  | { session: Session; response?: undefined }
  | { session?: undefined; response: Response };

function unauthenticated(): SessionResult {
  const body: ErrorEnvelope = {
    error: { code: "UNAUTHENTICATED", message: "Authentication required." },
  };
  return { response: Response.json(body, { status: 401 }) };
}

/** Keys are 256-bit random, so a plain SHA-256 is enough (no salt/slow hash needed). */
export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** `Authorization: Bearer <personal API key>` → the key owner's session. */
async function apiKeySession(header: string): Promise<SessionResult> {
  const key = header.match(/^Bearer\s+(\S+)\s*$/i)?.[1];
  if (!key) return unauthenticated();
  const user = await prisma.user.findUnique({
    where: { apiKeyHash: hashApiKey(key) },
    select: {
      id: true, name: true, email: true, emailVerified: true, image: true,
      timezone: true, role: true, disabled: true, createdAt: true, updatedAt: true,
    },
  });
  if (!user || user.disabled) return unauthenticated();
  // shortcut: no real Session row exists; routes only read session.user, add a row if one ever reads session.session.
  return { session: { user, session: null } as unknown as Session };
}

export async function requireSession(request: Request): Promise<SessionResult> {
  const authorization = request.headers.get("authorization");
  if (authorization) return apiKeySession(authorization);

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return unauthenticated();
  return { session };
}

export function isAdminRole(role: unknown): boolean {
  return role === "admin";
}

/**
 * Guard for every `/api/admin/**` handler (Story 7.1, AD-16): 401 without a
 * session, 403 for a non-admin.
 */
export async function requireAdmin(request: Request): Promise<SessionResult> {
  // The API key never grants admin, even when its owner is an admin.
  if (request.headers.has("authorization")) {
    return { response: fail(403, "FORBIDDEN", "Admin access required.") };
  }
  const result = await requireSession(request);
  if (result.response) return result;
  if (!isAdminRole((result.session.user as { role?: unknown }).role)) {
    return { response: fail(403, "FORBIDDEN", "Admin access required.") };
  }
  return result;
}

/**
 * Server-component session lookup (spec-1-5). Cached per request so the shell
 * layout and the auth-page layouts share one real `auth.api.getSession` check.
 */
export const getServerSession = cache(async () =>
  auth.api.getSession({ headers: await headers() })
);
