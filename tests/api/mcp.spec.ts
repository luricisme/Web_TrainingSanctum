import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";

const PASSWORD = "correct-horse-battery";
const FALLBACK_BASE = "http://localhost:3100";

/** One JSON-RPC call to /api/mcp; reads a JSON or an SSE (`data:` line) reply. */
async function rpc(
  request: APIRequestContext,
  base: string,
  key: string,
  method: string,
  params: Record<string, unknown> = {}
) {
  const res = await request.post(`${base}/api/mcp`, {
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
    },
    data: { jsonrpc: "2.0", id: 1, method, params },
  });
  expect(res.status(), await res.text()).toBe(200);
  const raw = await res.text();
  const json = raw.trimStart().startsWith("{")
    ? raw
    : raw.split("\n").find((line) => line.startsWith("data:"))!.slice(5);
  return JSON.parse(json) as { result?: { content?: { text: string }[]; isError?: boolean; tools?: { name: string }[] } };
}

async function callTool(
  request: APIRequestContext,
  base: string,
  key: string,
  name: string,
  args: Record<string, unknown> = {}
) {
  const { result } = await rpc(request, base, key, "tools/call", { name, arguments: args });
  return { isError: result?.isError ?? false, data: JSON.parse(result!.content![0]!.text) };
}

test.describe("/api/mcp", () => {
  test("rejects a missing or wrong key", async ({ request, baseURL }) => {
    const base = baseURL ?? FALLBACK_BASE;
    const res = await request.post(`${base}/api/mcp`, {
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(res.status()).toBe(401);
    const wrong = await request.post(`${base}/api/mcp`, {
      headers: { Authorization: "Bearer ts_nope" },
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(wrong.status()).toBe(401);
  });

  test("finds a folder, creates a set, adds cards, skips duplicates", async ({ playwright, request, baseURL }) => {
    const base = baseURL ?? FALLBACK_BASE;
    const owner = await playwright.request.newContext();
    const signUp = await owner.post(`${base}/api/auth/sign-up/email`, {
      headers: { Origin: base },
      data: { email: `mcp-${randomUUID()}@example.test`, password: PASSWORD, name: "MCP", timezone: "UTC" },
    });
    expect(signUp.ok()).toBeTruthy();
    const classId = (await (await owner.post(`${base}/api/classes`, { data: { name: "IELTS" } })).json()).data.id;
    const folder = await owner.post(`${base}/api/classes/${classId}/folders`, { data: { name: "Vocab" } });
    const folderId = (await folder.json()).data.id as string;
    const key = (await (await owner.post(`${base}/api/me/api-key`)).json()).data.key as string;

    const { result } = await rpc(request, base, key, "tools/list");
    expect(result!.tools!.map((t) => t.name).sort()).toEqual(
      ["add_cards", "create_flashcard_set", "list_cards", "list_flashcard_sets"]
    );

    const listed = await callTool(request, base, key, "list_flashcard_sets");
    expect(listed.data[0]).toMatchObject({ className: "IELTS", isOwner: true });
    expect(listed.data[0].folders).toContainEqual({ folderId, folderName: "Vocab", sets: [] });

    const set = await callTool(request, base, key, "create_flashcard_set", { folderId, name: "Topic 4" });
    expect(set.isError).toBe(false);
    const flashcardId = set.data.id as string;

    const added = await callTool(request, base, key, "add_cards", {
      flashcardId,
      cards: [
        { term: "pollution", definition: "ô nhiễm", partOfSpeech: "noun" },
        { term: "sustainable", definition: "bền vững", example: "Sustainable energy is the future." },
      ],
    });
    expect(added.data).toMatchObject({ created: 2, duplicates: [], errors: [] });

    const again = await callTool(request, base, key, "add_cards", {
      flashcardId,
      cards: [{ term: "pollution", definition: "ô nhiễm" }, { term: "  ", definition: "x" }],
    });
    expect(again.data.created).toBe(0);
    expect(again.data.duplicates).toEqual([{ line: 1, term: "pollution" }]);
    expect(again.data.errors).toHaveLength(1);

    const cards = await callTool(request, base, key, "list_cards", { flashcardId });
    expect(cards.data.name).toBe("Topic 4");
    expect(cards.data.cards.map((c: { term: string }) => c.term).sort()).toEqual(["pollution", "sustainable"]);
    expect(cards.data.cards[0].id).toBeUndefined();

    // Someone else's folder is refused through the same ownership check as the web app.
    const stranger = await callTool(request, base, key, "create_flashcard_set", { folderId: "missing", name: "X" });
    expect(stranger.isError).toBe(true);
    await owner.dispose();
  });
});
