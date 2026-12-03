import { randomBytes } from "node:crypto";
import { prisma } from "@training-sanctum/db";
import { hashApiKey, requireSession } from "@/lib/session";
import { fail, ok } from "@/lib/api-response";

/**
 * The signed-in user's one personal API key (Settings). Managed only from a
 * cookie session, so a leaked key cannot mint or revoke keys.
 */
async function cookieUserId(request: Request): Promise<{ userId?: string; response?: Response }> {
  if (request.headers.has("authorization")) {
    return { response: fail(403, "FORBIDDEN", "Manage API keys from Settings.") };
  }
  const result = await requireSession(request);
  if (result.response) return { response: result.response };
  return { userId: result.session.user.id };
}

export async function GET(request: Request): Promise<Response> {
  const { userId, response } = await cookieUserId(request);
  if (response) return response;
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { apiKeyHash: true },
  });
  return ok({ hasKey: user.apiKeyHash !== null });
}

/** Creates a key, replacing any old one. The plaintext is returned only here. */
export async function POST(request: Request): Promise<Response> {
  const { userId, response } = await cookieUserId(request);
  if (response) return response;
  const key = `ts_${randomBytes(32).toString("base64url")}`;
  await prisma.user.update({ where: { id: userId }, data: { apiKeyHash: hashApiKey(key) } });
  return ok({ key }, 201);
}

export async function DELETE(request: Request): Promise<Response> {
  const { userId, response } = await cookieUserId(request);
  if (response) return response;
  await prisma.user.update({ where: { id: userId }, data: { apiKeyHash: null } });
  return ok({ hasKey: false });
}
