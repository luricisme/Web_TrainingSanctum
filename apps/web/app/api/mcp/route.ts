/**
 * MCP server for AI assistants (Claude Desktop, Claude Code, ...): four tools
 * to find flashcard sets and add cards. Auth is the caller's personal API key
 * (`Authorization: Bearer <key>`, Settings) or session cookie.
 *
 * Writes go through the existing Route Handlers in-process with the caller's
 * auth headers, so ownership checks, validation and duplicate skipping are
 * exactly the web app's.
 */
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { prisma } from "@training-sanctum/db";
import { MAX_CARDS_PER_BATCH } from "@training-sanctum/domain";
import { requireSession } from "@/lib/session";
import { POST as addCardsRoute } from "@/app/api/cards/batch/route";
import { GET as getFlashcardRoute } from "@/app/api/flashcards/[id]/route";
import { POST as createFlashcardRoute } from "@/app/api/folders/[id]/flashcards/route";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function text(value: unknown, isError = false): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }], isError };
}

/** Turns a Route Handler's `{data}` / `{error}` envelope into a tool result. */
async function fromRoute(response: Response, pick?: (data: never) => unknown): Promise<ToolResult> {
  const body = (await response.json()) as { data?: never; error?: unknown };
  if (!response.ok || body.error) return text(body.error ?? { status: response.status }, true);
  return text(pick ? pick(body.data as never) : body.data);
}

const cardSchema = z.object({
  term: z.string().describe("Word or phrase being learned"),
  definition: z.string().describe("Meaning, e.g. the Vietnamese translation"),
  partOfSpeech: z.string().optional().describe("e.g. noun, verb, adj"),
  example: z.string().optional().describe("Example sentence using the term"),
  context: z.string().optional().describe("Extra note: topic, IPA, collocations"),
});

function buildHandler(userId: string, authHeaders: Record<string, string>) {
  const internal = (path: string, init: RequestInit = {}) =>
    new Request(`http://internal${path}`, {
      ...init,
      headers: { ...authHeaders, "content-type": "application/json" },
    });
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  return createMcpHandler(
    (server) => {
      server.registerTool(
        "list_flashcard_sets",
        {
          title: "List flashcard sets",
          description:
            "Lists every Class → Folder → flashcard set the user can see, with ids and card counts. " +
            "Cards can only be added where isOwner is true. Call this first to find a folderId or flashcardId.",
          inputSchema: z.object({}),
        },
        async () => {
          const classes = await prisma.class.findMany({
            where: { OR: [{ userId }, { members: { some: { userId } } }] },
            orderBy: { name: "asc" },
            select: {
              id: true,
              name: true,
              userId: true,
              folders: {
                orderBy: { name: "asc" },
                select: {
                  id: true,
                  name: true,
                  flashcards: {
                    orderBy: { name: "asc" },
                    select: { id: true, name: true, _count: { select: { cards: true } } },
                  },
                },
              },
            },
          });
          return text(
            classes.map((c) => ({
              classId: c.id,
              className: c.name,
              isOwner: c.userId === userId,
              folders: c.folders.map((f) => ({
                folderId: f.id,
                folderName: f.name,
                sets: f.flashcards.map((s) => ({
                  flashcardId: s.id,
                  name: s.name,
                  cardCount: s._count.cards,
                })),
              })),
            }))
          );
        }
      );

      server.registerTool(
        "create_flashcard_set",
        {
          title: "Create flashcard set",
          description: "Creates an empty flashcard set in a folder the user owns. Names must be unique within the folder.",
          inputSchema: z.object({
            folderId: z.string().describe("From list_flashcard_sets"),
            name: z.string().describe("Set name, e.g. 'Topic 4 - Environment'"),
          }),
        },
        async ({ folderId, name }) =>
          fromRoute(
            await createFlashcardRoute(
              internal(`/api/folders/${folderId}/flashcards`, {
                method: "POST",
                body: JSON.stringify({ name }),
              }),
              params(folderId)
            )
          )
      );

      server.registerTool(
        "add_cards",
        {
          title: "Add cards",
          description:
            `Adds up to ${MAX_CARDS_PER_BATCH} cards to a flashcard set the user owns. ` +
            "Terms already in the set are skipped, not duplicated. " +
            "Returns how many were created plus any duplicates and invalid rows. Split bigger lists into several calls.",
          inputSchema: z.object({
            flashcardId: z.string().describe("From list_flashcard_sets or create_flashcard_set"),
            cards: z.array(cardSchema).min(1).max(MAX_CARDS_PER_BATCH),
          }),
        },
        async ({ flashcardId, cards }) =>
          fromRoute(
            await addCardsRoute(
              internal("/api/cards/batch", {
                method: "POST",
                body: JSON.stringify({
                  flashcardId,
                  source: "import",
                  cards: cards.map((card, i) => ({ ...card, line: i + 1 })),
                }),
              })
            )
          )
      );

      server.registerTool(
        "list_cards",
        {
          title: "List cards",
          description: "Lists the cards already in a flashcard set (term, definition, part of speech, example, context).",
          inputSchema: z.object({
            flashcardId: z.string().describe("From list_flashcard_sets"),
          }),
        },
        async ({ flashcardId }) =>
          fromRoute(
            await getFlashcardRoute(internal(`/api/flashcards/${flashcardId}`), params(flashcardId)),
            (data: { flashcard: { name: string }; cards: Record<string, unknown>[] }) => ({
              name: data.flashcard.name,
              cards: data.cards.map((card) => ({ ...card, id: undefined })),
            })
          )
      );
    },
    { serverInfo: { name: "training-sanctum", version: "1.0.0" } }
  );
}

async function handler(request: Request): Promise<Response> {
  const auth = await requireSession(request);
  if (auth.response) return auth.response;

  const authHeaders: Record<string, string> = {};
  for (const name of ["authorization", "cookie"]) {
    const value = request.headers.get(name);
    if (value) authHeaders[name] = value;
  }
  // Built per request so each tool runs as the caller.
  return buildHandler(auth.session.user.id, authHeaders)(request);
}

export { handler as GET, handler as POST, handler as DELETE };
