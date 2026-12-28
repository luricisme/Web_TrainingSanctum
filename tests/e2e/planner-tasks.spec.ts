import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { prisma } from "@training-sanctum/db";

async function register(page: Page) {
  const email = `e2e-planner-task-${randomUUID()}@example.test`;
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Planner Task");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("/review");
  return email;
}

async function shoot(page: Page, name: string) {
  mkdirSync("test-results/screenshots", { recursive: true });
  for (const theme of ["dark", "light"] as const) {
    await page.evaluate((t) => {
      if (t === "light") document.documentElement.dataset.theme = "light";
      else delete document.documentElement.dataset.theme;
    }, theme);
    await page.screenshot({
      path: `test-results/screenshots/${name}-${theme}.png`,
      animations: "disabled",
    });
  }
}

test("first task: inline category, add, tick done once, edit and delete", async ({ page }) => {
  const email = await register(page);
  await page.goto("/planner");
  await expect(page.getByText("Nothing planned for today.")).toBeVisible();
  await shoot(page, "planner-tasks-empty");

  await page.getByRole("button", { name: "+ Add task" }).click();
  const dialog = page.getByRole("dialog", { name: "Add task" });
  await expect(dialog.getByText("Create a category")).toBeVisible();
  await dialog.getByLabel("Category name").fill("Study");
  await dialog.getByRole("button", { name: "Create category" }).click();

  await dialog.getByRole("button", { name: "Add task" }).click();
  await expect(dialog.getByRole("alert").first()).toBeVisible();
  await dialog.getByLabel("Title").fill("Read chapter 3");
  await dialog.getByLabel("Start time (optional)").fill("09:30");
  await dialog.getByLabel("Estimate (minutes)").fill("4");
  await dialog.getByRole("button", { name: "Add task" }).click();
  await expect(dialog.getByText(/Enter whole minutes/).first()).toBeVisible();
  await dialog.getByLabel("Estimate (minutes)").fill("25");
  await shoot(page, "planner-tasks-modal");
  await dialog.getByRole("button", { name: "Add task" }).click();

  const row = page.getByRole("listitem").filter({ hasText: "Read chapter 3" });
  await expect(row).toBeVisible();
  await expect(row).toContainText("0 / 25");
  await expect(row).toContainText("09:30");

  await page.getByRole("button", { name: "+ Add task" }).click();
  const second = page.getByRole("dialog", { name: "Add task" });
  await second.getByLabel("Title").fill("Plan the week");
  await second.getByLabel("Estimate (minutes)").fill("30");
  await second.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Plan the week" })).toBeVisible();
  await shoot(page, "planner-tasks-list");

  const badge = page.getByRole("button", { name: /Planner Task, .* XP$/ });
  const before = await badge.getAttribute("aria-label");
  expect(before).toContain("0 / 10 XP");
  await row.getByRole("checkbox").check();
  await expect(row.getByRole("checkbox")).toBeChecked();
  // The Realm badge updates without a reload.
  await expect(badge).toHaveAttribute("aria-label", /5 \/ 10 XP$/);
  expect(await badge.getAttribute("aria-label")).not.toBe(before);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  await expect
    .poll(async () => (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).cultivationXp)
    .toBe(5);
  await row.getByRole("checkbox").uncheck();
  await expect(row.getByRole("checkbox")).not.toBeChecked();
  await row.getByRole("checkbox").check();
  await expect(row.getByRole("checkbox")).toBeChecked();
  expect(await prisma.xpEvent.count({ where: { userId: user.id, reason: "TASK_DONE" } })).toBe(1);
  await shoot(page, "planner-tasks-done");

  await page.getByRole("button", { name: "Options for Plan the week" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit task" });
  await edit.getByLabel("Title").fill("Plan next week");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Plan next week")).toBeVisible();

  await page.getByRole("button", { name: "Options for Plan next week" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const del = page.getByRole("dialog", { name: "Delete task" });
  await expect(del).toContainText("Plan next week");
  await shoot(page, "planner-tasks-delete");
  await del.getByRole("button", { name: "Delete task" }).click();
  await expect(page.getByText("Plan next week")).toHaveCount(0);
});

test("day arrows move between days and the layout fits 390px", async ({ page }) => {
  await register(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/planner");
  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page.getByText(/Nothing planned for/)).toBeVisible();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page.getByText("Nothing planned for today.")).toBeVisible();
  await shoot(page, "planner-tasks-390");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test("a task over its estimate shows actual / estimate in warning", async ({ page }) => {
  const email = await register(page);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const today = await page.evaluate(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const category = await prisma.taskCategory.create({
    data: { userId: user.id, name: "Deep work", color: "SKY" },
  });
  await prisma.task.create({
    data: {
      userId: user.id,
      categoryId: category.id,
      title: "Over budget",
      localDay: new Date(`${today}T00:00:00.000Z`),
      estimateMinutes: 25,
      loggedMinutes: 30,
    },
  });
  await page.goto("/planner");
  await expect(page.getByText("30 / 25")).toHaveClass(/text-warning/);
});

test("the row menu of a single task is not clipped by the list", async ({ page }) => {
  const email = await register(page);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const today = await page.evaluate(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const category = await prisma.taskCategory.create({
    data: { userId: user.id, name: "Deep work", color: "SKY" },
  });
  await prisma.task.create({
    data: {
      userId: user.id,
      categoryId: category.id,
      title: "Only task",
      localDay: new Date(`${today}T00:00:00.000Z`),
      estimateMinutes: 25,
    },
  });
  await page.goto("/planner");
  await page.getByRole("button", { name: "Options for Only task" }).click();
  const del = page.getByRole("menuitem", { name: "Delete" });
  await expect(del).toBeVisible();
  // A clipped menu is still "visible" to Playwright; check what is really on top.
  const reachable = await del.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit === el || el.contains(hit);
  });
  expect(reachable).toBe(true);
  await shoot(page, "planner-tasks-menu");
});

test("overdue strip shows, moves tasks to today and disappears", async ({ page }) => {
  const email = await register(page);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const category = await prisma.taskCategory.create({
    data: { userId: user.id, name: "Study", color: "SKY" },
  });
  for (const [title, day] of [
    ["Old reading", "2020-01-02"],
    ["Older notes", "2020-01-01"],
  ] as const) {
    await prisma.task.create({
      data: {
        userId: user.id,
        categoryId: category.id,
        title,
        localDay: new Date(`${day}T00:00:00.000Z`),
        estimateMinutes: 25,
      },
    });
  }
  await page.goto("/planner");
  await expect(page.getByText("2 overdue")).toBeVisible();
  await shoot(page, "planner-overdue-1280");
  await page.setViewportSize({ width: 390, height: 844 });
  await shoot(page, "planner-overdue-390");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.getByRole("button", { name: "Move all to today" }).click();
  await expect(page.getByText(/overdue/)).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Old reading" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Older notes" })).toBeVisible();
});

const TRACKS = [
  { id: "1204", title: "Slow Rain", artist: "Marlow", licence: "CC BY-NC-SA 3.0", licenceUrl: "https://creativecommons.org/licenses/by-nc-sa/3.0/", shareUrl: "https://example.test/t/1204", streamUrl: "https://example.test/1204.mp3", duration: 180 },
  { id: "1205", title: "Paper Lanterns", artist: "Ode", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0/", shareUrl: "https://example.test/t/1205", streamUrl: "https://example.test/1205.mp3", duration: 200 },
];

test("music: pick a track on a task, last pick is offered first, Jamendo down still saves", async ({ page }) => {
  let down = false;
  await page.route("**/api/planner/music/**", async (route) => {
    const url = new URL(route.request().url());
    if (down) {
      await route.fulfill({ status: 502, json: { error: { code: "MUSIC_UNAVAILABLE", message: "Music is unavailable right now." } } });
    } else if (url.pathname.endsWith("/search")) {
      await route.fulfill({ json: { data: TRACKS } });
    } else {
      const track = TRACKS.find((t) => url.pathname.endsWith(`/${t.id}`));
      await route.fulfill(track ? { json: { data: track } } : { status: 404, json: { error: { code: "NOT_FOUND", message: "x" } } });
    }
  });
  await register(page);
  await page.goto("/planner");
  await page.getByRole("button", { name: "+ Add task" }).click();
  const dialog = page.getByRole("dialog", { name: "Add task" });
  await dialog.getByLabel("Category name").fill("Study");
  await dialog.getByRole("button", { name: "Create category" }).click();
  await dialog.getByLabel("Title").fill("Read with music");
  await dialog.getByRole("button", { name: "Choose a track" }).click();
  await dialog.getByLabel("Search tracks").fill("rain");
  await dialog.getByLabel("Search tracks").press("Enter");
  await shoot(page, "planner-music-search");
  await dialog.getByRole("button", { name: /Slow Rain/ }).click();
  await expect(dialog.getByRole("link", { name: "CC BY-NC-SA 3.0" })).toBeVisible();
  await shoot(page, "planner-music-picked");
  await dialog.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Read with music" })).toBeVisible();

  // Another Music field offers the last pick first.
  await page.getByRole("button", { name: "+ Add task" }).click();
  const second = page.getByRole("dialog", { name: "Add task" });
  await second.getByRole("button", { name: "Choose a track" }).click();
  await expect(second.getByText("Last picked")).toBeVisible();
  await expect(second.getByRole("button", { name: /Slow Rain/ })).toBeVisible();
  await second.getByRole("button", { name: "Cancel" }).click();

  // Jamendo down: the stored track shows "Music unavailable" and Save still works.
  down = true;
  await page.reload();
  await page.getByRole("button", { name: "Options for Read with music" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit task" });
  await expect(edit.getByText("Music unavailable")).toBeVisible();
  await shoot(page, "planner-music-unavailable");
  await edit.getByLabel("Title").fill("Read with music 2");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Read with music 2" })).toBeVisible();
  const stored = await prisma.task.findFirstOrThrow({ where: { title: "Read with music 2" } });
  expect(stored.musicTrack).toEqual({ source: "jamendo", trackId: "1204" });
});

async function stubMusic(page: Page) {
  await page.route("**/api/planner/music/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/search")) {
      await route.fulfill({ json: { data: TRACKS } });
    } else {
      const track = TRACKS.find((t) => url.pathname.endsWith(`/${t.id}`));
      await route.fulfill(track ? { json: { data: track } } : { status: 404, json: { error: { code: "NOT_FOUND", message: "x" } } });
    }
  });
}

test("music: category modal picks, saves and clears a track; a task inherits it", async ({ page }) => {
  await stubMusic(page);
  await register(page);
  await page.goto("/planner");
  await page.getByRole("button", { name: "Categories" }).click();
  const modal = page.getByRole("dialog", { name: "Categories" });
  await modal.getByLabel("Category name").fill("Focus");
  await modal.getByRole("button", { name: "Choose a track" }).click();
  await modal.getByLabel("Search tracks").fill("lanterns");
  await modal.getByLabel("Search tracks").press("Enter");
  await modal.getByRole("button", { name: /Paper Lanterns/ }).click();
  await modal.getByRole("button", { name: "Create category" }).click();

  await page.getByRole("button", { name: "Options for Focus" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await expect(modal.getByText("Paper Lanterns")).toBeVisible();
  await expect(modal.getByRole("link", { name: "CC BY 3.0" })).toBeVisible();
  await modal.getByRole("button", { name: "Cancel" }).click();
  await modal.getByRole("button", { name: "Close" }).click();

  // A Task with no track of its own shows the Category's.
  await page.getByRole("button", { name: "+ Add task" }).click();
  const task = page.getByRole("dialog", { name: "Add task" });
  await expect(task.getByText("Uses the category's track")).toBeVisible();
  await expect(task.getByText("Paper Lanterns")).toBeVisible();
  await task.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Categories" }).click();
  await page.getByRole("button", { name: "Options for Focus" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await modal.getByRole("button", { name: "None" }).click();
  await shoot(page, "planner-music-category-none");
  await modal.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Options for Focus" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await expect(modal.getByText("No music")).toBeVisible();
});

test("drag a task by its handle to change its priority; arrow keys move it too", async ({ page }) => {
  const email = await register(page);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const today = await page.evaluate(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const category = await prisma.taskCategory.create({
    data: { userId: user.id, name: "Work", color: "LAVENDER" },
  });
  for (const [i, title] of ["First", "Second", "Third"].entries()) {
    await prisma.task.create({
      data: {
        userId: user.id,
        categoryId: category.id,
        title,
        localDay: new Date(`${today}T00:00:00.000Z`),
        estimateMinutes: 30,
        createdAt: new Date(Date.now() - (3 - i) * 60_000),
      },
    });
  }
  await page.goto("/planner");
  const titles = () => page.locator("ul li p.text-body").allTextContents();
  await expect.poll(titles).toEqual(["First", "Second", "Third"]);

  // Drag Third above First.
  const handle = page.getByRole("button", { name: "Reorder Third" });
  const target = await page.getByRole("button", { name: "Reorder First" }).boundingBox();
  const from = await handle.boundingBox();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(from!.x + from!.width / 2, target!.y, { steps: 8 });
  await shoot(page, "planner-tasks-dragging");
  await page.mouse.up();
  await expect.poll(titles).toEqual(["Third", "First", "Second"]);
  await expect
    .poll(async () =>
      (await prisma.task.findMany({ where: { userId: user.id }, orderBy: { sortOrder: "asc" } })).map((t) => t.title)
    )
    .toEqual(["Third", "First", "Second"]);

  // The order survives a reload; Arrow Down moves the focused handle's task one step.
  await page.reload();
  await expect.poll(titles).toEqual(["Third", "First", "Second"]);
  await page.getByRole("button", { name: "Reorder Third" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(titles).toEqual(["First", "Third", "Second"]);
  await expect(page.getByRole("button", { name: "Reorder Third" })).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Third moved to position 2 of 3." })).toBeAttached();
  await shoot(page, "planner-tasks-reordered");
});

/** Today's Tasks for the signed-in user, in this order. */
async function seedBoard(
  page: Page,
  tasks: {
    title: string;
    done?: boolean;
    inProgress?: boolean;
    loggedMinutes?: number;
    startAt?: Date;
    sortOrder?: number;
  }[],
  dayOffset = 0
) {
  const email = await register(page);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const today = await page.evaluate(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const categories = [
    await prisma.taskCategory.create({ data: { userId: user.id, name: "Study", color: "SKY" } }),
    await prisma.taskCategory.create({ data: { userId: user.id, name: "Work", color: "BUTTER" } }),
  ];
  for (const [i, task] of tasks.entries()) {
    await prisma.task.create({
      data: {
        userId: user.id,
        categoryId: categories[i % 2]!.id,
        localDay: new Date(Date.parse(`${today}T00:00:00.000Z`) + dayOffset * 86_400_000),
        estimateMinutes: 25 * ((i % 3) + 1),
        createdAt: new Date(Date.now() - (tasks.length - i) * 60_000),
        ...task,
      },
    });
  }
  return {
    row: (title: string) => prisma.task.findFirstOrThrow({ where: { userId: user.id, title } }),
    awards: () => prisma.xpEvent.count({ where: { userId: user.id, reason: "TASK_DONE" } }),
  };
}

const column = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const cards = (page: Page, name: string) => () =>
  column(page, name).getByRole("listitem").locator("p").allTextContents();

/** Picks a card up by its handle and carries the pointer to a point, without letting go. */
async function carry(page: Page, title: string, to: { x: number; y: number }) {
  const from = (await page.getByRole("button", { name: `Reorder ${title}` }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

const BOARD = [
  { title: "Read chapter 3 of the IELTS grammar guide and note every conditional" },
  { title: "Reply to the design review" },
  { title: "Mock listening test", loggedMinutes: 90, inProgress: true },
  { title: "Write the release notes", inProgress: true },
  { title: "Water the plants", done: true, loggedMinutes: 25 },
];

test("board: each task is in one column with counts; at 390px every move works from the menu", async ({ page }) => {
  const db = await seedBoard(page, BOARD);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/planner");
  await expect.poll(cards(page, "To do")).toEqual([BOARD[0]!.title, BOARD[1]!.title]);
  expect(await cards(page, "In progress")()).toEqual([BOARD[2]!.title, BOARD[3]!.title]);
  expect(await cards(page, "Done")()).toEqual([BOARD[4]!.title]);
  await expect(column(page, "To do")).toContainText("2 tasks");
  await expect(column(page, "Done")).toContainText("1 task");
  await shoot(page, "planner-board-1280");
  for (const width of [1024, 768]) {
    await page.setViewportSize({ width, height: 1024 });
    await noOverflow(page);
    await shoot(page, `planner-board-${width}`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  const tops = await Promise.all(
    ["To do", "In progress", "Done"].map(async (name) => (await column(page, name).boundingBox())!)
  );
  expect(tops[0]!.y + tops[0]!.height).toBeLessThan(tops[1]!.y);
  expect(tops[1]!.y + tops[1]!.height).toBeLessThan(tops[2]!.y);
  await shoot(page, "planner-board-390");

  const title = "Reply to the design review";
  const options = page.getByRole("button", { name: `Options for ${title}` });
  await options.click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "Edit",
    "Start pomodoro",
    "Move to In progress",
    "Move to Done",
    "Delete",
  ]);
  await shoot(page, "planner-board-menu-390");
  for (const to of ["In progress", "Done", "To do"]) {
    if (to !== "In progress") await options.click();
    await page.getByRole("menuitem", { name: `Move to ${to}` }).click();
    await expect(column(page, to).getByText(title)).toBeVisible();
    await expect(options).toBeFocused();
    await expect(page.getByRole("status").filter({ hasText: `${title} moved to ${to}.` })).toBeAttached();
  }
  // The award first: `done` is also false before the queued saves have run.
  await expect.poll(db.awards).toBe(1);
  await expect.poll(async () => (await db.row(title)).done).toBe(false);
});

test("keyboard: Left and Right change the column, keep focus, announce and persist", async ({ page }) => {
  const db = await seedBoard(page, [{ title: "First" }, { title: "Second" }]);
  await page.goto("/planner");
  const handle = page.getByRole("button", { name: "Reorder First" });
  await handle.focus();
  await page.keyboard.press("ArrowLeft"); // Already in the first column.
  // A held key (the second `down` is a repeat) stops after one column.
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("ArrowRight");
  await page.keyboard.up("ArrowRight");
  await expect.poll(cards(page, "In progress")).toEqual(["First"]);
  await expect(handle).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "First moved to In progress." })).toBeAttached();
  await expect.poll(async () => (await db.row("First")).inProgress).toBe(true);
  await page.reload();
  await expect.poll(cards(page, "In progress")).toEqual(["First"]);
  expect(await db.awards()).toBe(0);

  // Two quick presses are saved in order.
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await expect(handle).toBeFocused();
  await expect.poll(db.awards).toBe(1);
  await expect.poll(async () => (await db.row("First")).done).toBe(false);
  expect(await cards(page, "In progress")()).toEqual(["First"]);
  await expect(handle).toBeFocused();
});

test("checkbox: an in-progress task ticked then unticked returns to In progress", async ({ page }) => {
  const db = await seedBoard(page, [{ title: "Other" }, { title: "Working", inProgress: true }]);
  await page.goto("/planner");
  const box = page.getByRole("checkbox", { name: /^Mark Working/ });
  await box.check();
  await expect.poll(cards(page, "Done")).toEqual(["Working"]);
  await expect(box).toBeFocused();
  await expect.poll(async () => (await db.row("Working")).done).toBe(true);
  await box.uncheck();
  await expect.poll(cards(page, "In progress")).toEqual(["Working"]);
  await expect.poll(async () => (await db.row("Working")).done).toBe(false);
  expect(await db.awards()).toBe(1);
});

test("a card moved without a position is last, and stays last once saved", async ({ page }) => {
  const db = await seedBoard(page, [
    { title: "Reopened", inProgress: true, sortOrder: 0 },
    { title: "Untimed", inProgress: true, sortOrder: 1 },
    { title: "Timed", startAt: new Date() },
  ]);
  await page.goto("/planner");
  const box = page.getByRole("checkbox", { name: /^Mark Reopened/ });
  await box.check();
  await expect.poll(async () => (await db.row("Reopened")).done).toBe(true);
  await box.uncheck();
  await expect.poll(cards(page, "In progress")).toEqual(["Untimed", "Reopened"]);
  await page.getByRole("button", { name: "Reorder Timed" }).focus();
  await page.keyboard.press("ArrowRight");
  const order = ["Untimed", "Reopened", "Timed"];
  await expect.poll(cards(page, "In progress")).toEqual(order);
  await expect
    .poll(() => Promise.all(order.map(async (title) => (await db.row(title)).sortOrder)))
    .toEqual([0, 1, 2]);
  await page.waitForLoadState("networkidle");
  expect(await cards(page, "In progress")()).toEqual(order);
  await page.reload();
  await expect.poll(cards(page, "In progress")).toEqual(order);
});

test("the board holds the latest move while its save is pending, on its own day", async ({ page }) => {
  const db = await seedBoard(page, [{ title: "First" }, { title: "Second" }]);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/planner/tasks/*/done", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/planner");
  await page.getByRole("button", { name: "Reorder First" }).focus();
  const second = page.waitForRequest("**/api/planner/tasks/*/done");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  // Saves run in order, so the second request means the first response has arrived.
  await second;
  expect((await db.row("First")).inProgress).toBe(true);
  await page.waitForTimeout(200);
  expect(await cards(page, "Done")()).toEqual(["First"]);

  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page.getByText(/Nothing planned for/)).toBeVisible();
  await expect(page.getByText("First", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect.poll(cards(page, "Done")).toEqual(["First"]);

  release();
  await expect.poll(db.awards).toBe(1);
  expect(await cards(page, "Done")()).toEqual(["First"]);
});

test("a queued move still saves the status when the card's earlier save failed", async ({ page }) => {
  const db = await seedBoard(page, [{ title: "Loose" }, { title: "One", inProgress: true }]);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.goto("/planner");
  const { id } = await db.row("Loose");
  await page.route(
    `**/api/planner/tasks/${id}`,
    async (route) => {
      await held;
      await route.fulfill({ status: 500, json: { error: { code: "INTERNAL", message: "x" } } });
    },
    { times: 1 }
  );
  await page.getByRole("button", { name: "Reorder Loose" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowUp");
  release();
  await expect.poll(async () => (await db.row("One")).sortOrder).toBe(1);
  expect(await db.row("Loose")).toMatchObject({ inProgress: true, sortOrder: 0 });
  await expect.poll(cards(page, "In progress")).toEqual(["Loose", "One"]);
});

test("finishing an overdue task clears the Overdue strip without a reload", async ({ page }) => {
  await seedBoard(page, [{ title: "Late" }], -1);
  await page.goto("/planner");
  await expect(page.getByText("1 overdue")).toBeVisible();
  await page.getByRole("button", { name: "Previous day" }).click();
  await page.getByRole("checkbox", { name: /^Mark Late/ }).check();
  await expect.poll(cards(page, "Done")).toEqual(["Late"]);
  await expect(page.getByText(/overdue/)).toHaveCount(0);
});

test("drag: between two cards of another column, out of Done, and nowhere", async ({ page }) => {
  const db = await seedBoard(page, [
    { title: "Loose" },
    { title: "One", inProgress: true },
    { title: "Two", inProgress: true },
    { title: "Finished", done: true, inProgress: true },
  ]);
  await page.goto("/planner");
  await expect.poll(cards(page, "In progress")).toEqual(["One", "Two"]);

  // Outside every column, and Esc over one: nothing changes.
  let requests = 0;
  page.on("request", (r) => {
    if (["PATCH", "PUT", "POST"].includes(r.method()) && r.url().includes("/planner/tasks")) requests++;
  });
  await carry(page, "Loose", { x: 5, y: 5 });
  await page.mouse.up();
  const two = (await column(page, "In progress").getByRole("listitem").nth(1).boundingBox())!;
  const between = { x: two.x + 40, y: two.y + 4 };
  await carry(page, "Loose", between);
  await shoot(page, "planner-board-dragging");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect(await cards(page, "To do")()).toEqual(["Loose"]);
  expect(requests).toBe(0);

  await carry(page, "Loose", between);
  await page.mouse.up();
  await expect.poll(cards(page, "In progress")).toEqual(["One", "Loose", "Two"]);
  await expect(
    page.getByRole("status").filter({ hasText: "Loose moved to In progress, position 2 of 3." })
  ).toBeAttached();
  await expect(page.getByRole("button", { name: "Reorder Loose" })).toBeFocused();
  await expect.poll(async () => (await db.row("Two")).sortOrder).toBe(2);
  await page.reload();
  await expect.poll(cards(page, "In progress")).toEqual(["One", "Loose", "Two"]);

  // Done card onto the empty To do column.
  const todo = (await column(page, "To do").boundingBox())!;
  await carry(page, "Finished", { x: todo.x + todo.width / 2, y: todo.y + todo.height / 2 });
  await page.mouse.up();
  await expect.poll(cards(page, "To do")).toEqual(["Finished"]);
  await expect
    .poll(async () => {
      const { done, inProgress } = await db.row("Finished");
      return { done, inProgress };
    })
    .toEqual({ done: false, inProgress: false });

  // Onto Done: one award.
  const done = (await column(page, "Done").boundingBox())!;
  await carry(page, "One", { x: done.x + done.width / 2, y: done.y + done.height / 2 });
  await page.mouse.up();
  await expect.poll(cards(page, "Done")).toEqual(["One"]);
  await expect.poll(db.awards).toBe(1);
});

test("a move that fails rolls back with an alert; when only the order fails the status stays", async ({ page }) => {
  const db = await seedBoard(page, [
    { title: "Loose" },
    { title: "One", inProgress: true },
    { title: "Two", inProgress: true },
  ]);
  const refuse = { status: 500, json: { error: { code: "INTERNAL", message: "x" } } };
  await page.goto("/planner");
  await expect.poll(cards(page, "To do")).toEqual(["Loose"]);
  const loose = await db.row("Loose");
  const url = `**/api/planner/tasks/${loose.id}`;
  await page.route(url, (route) => route.fulfill(refuse));
  await page.route(`${url}/done`, (route) => route.fulfill(refuse));
  const alert = page.getByRole("alert").filter({ hasText: "Could not" });

  const handle = page.getByRole("button", { name: "Reorder Loose" });
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await expect(alert).toHaveText("Could not move Loose.");
  await expect.poll(cards(page, "To do")).toEqual(["Loose"]);
  await expect(handle).toBeFocused();
  // The failed move is no longer announced as done, so a retry is heard again.
  await expect(page.getByRole("status").filter({ hasText: "Loose moved" })).toHaveCount(0);
  await shoot(page, "planner-board-error");
  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page.getByText(/Nothing planned for/)).toBeVisible();
  await expect(alert).toHaveCount(0);
  await expect(page.getByText("Loose", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Previous day" }).click();
  // On a phone the message stays in view when the board is scrolled.
  await page.setViewportSize({ width: 390, height: 500 });
  await column(page, "Done").scrollIntoViewIfNeeded();
  await expect(alert).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("checkbox", { name: "Mark Loose done" }).click();
  await expect(alert).toHaveText("Could not move Loose.");
  await expect.poll(cards(page, "To do")).toEqual(["Loose"]);
  expect(await db.awards()).toBe(0);

  await page.unroute(url);
  await page.route("**/api/planner/tasks/reorder", (route) => route.fulfill(refuse));
  const two = (await column(page, "In progress").getByRole("listitem").nth(1).boundingBox())!;
  await carry(page, "Loose", { x: two.x + 40, y: two.y + 4 });
  await page.mouse.up();
  await expect(alert).toHaveText("Could not save the new order.");
  await expect.poll(async () => (await cards(page, "In progress")()).sort()).toEqual(["Loose", "One", "Two"]);
  expect(await db.row("Loose")).toMatchObject({ inProgress: true, sortOrder: null });
});

test("starting a pomodoro moves the task to In progress without a reload", async ({ page }) => {
  await seedBoard(page, [{ title: "Focus on this" }, { title: "Already on it", inProgress: true }]);
  // The picker lists In progress first.
  await page.goto("/planner/pomodoro");
  await expect(page.getByRole("link", { name: /Focus on this|Already on it/ })).toContainText([
    "Already on it",
    "Focus on this",
  ]);
  await page.goto("/planner");
  await page.getByRole("button", { name: "Options for Focus on this" }).click();
  await page.getByRole("menuitem", { name: "Start pomodoro" }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await page.goBack();
  await expect.poll(cards(page, "In progress")).toContain("Focus on this");
});

test("repeat: presets follow the day, Custom stays, scope step on edit and delete", async ({ page }) => {
  const email = await register(page);
  const { id: userId } = await prisma.user.findUniqueOrThrow({ where: { email } });
  await prisma.taskCategory.create({ data: { userId, name: "Study", color: "SKY" } });
  await page.goto("/planner");

  /** The current screen in both themes, at desktop width and at 390px. */
  const shootBoth = async (name: string) => {
    await shoot(page, `${name}-1280`);
    await page.setViewportSize({ width: 390, height: 844 });
    await shoot(page, `${name}-390`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    await page.setViewportSize({ width: 1280, height: 720 });
  };
  const menu = async (title: string, item: string) => {
    await page.getByRole("button", { name: `Options for ${title}` }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };
  const titles = () => page.getByRole("listitem").locator("p").allTextContents();

  await page.getByRole("button", { name: "+ Add task" }).click();
  const add = page.getByRole("dialog", { name: "Add task" });
  const repeat = add.getByLabel("Repeat", { exact: true });
  await add.getByLabel("Title").fill("Stretch");
  await add.getByLabel("Day", { exact: true }).fill("2027-03-01");
  await expect(repeat.locator("option:checked")).toHaveText("Does not repeat");
  await expect(repeat.locator("option")).toHaveText([
    "Does not repeat",
    "Daily",
    "Weekly on Monday",
    "Monthly on the first Monday",
    "Annually on 1 March",
    "Every weekday (Monday to Friday)",
    "Custom…",
  ]);
  await repeat.selectOption({ label: "Weekly on Monday" });
  await add.getByLabel("Day", { exact: true }).fill("");
  await add.getByRole("button", { name: "Add task" }).click();
  await expect(add.getByText("Choose a day.")).toBeVisible();
  await add.getByLabel("Day", { exact: true }).fill("2027-03-02");
  await expect(repeat.locator("option:checked")).toHaveText("Weekly on Tuesday");

  // Custom opens in place, on the rule chosen before it, and does not follow the day.
  await repeat.selectOption({ label: "Custom…" });
  await expect(add.getByRole("checkbox", { name: "Tuesday" })).toBeChecked();
  await add.getByLabel("Day", { exact: true }).fill("2027-03-01");
  await expect(add.getByRole("checkbox", { name: "Tuesday" })).toBeChecked();
  await add.getByRole("checkbox", { name: "Wednesday" }).focus();
  await page.keyboard.press("Space");

  // A month or a year repeats on what names the day.
  await add.getByLabel("Unit").selectOption({ label: "month" });
  await expect(add.getByLabel("On", { exact: true }).locator("option")).toHaveText(["Day 1", "The first Monday"]);
  await add.getByLabel("On", { exact: true }).selectOption({ label: "The first Monday" });
  await shootBoth("planner-repeat-custom-month");
  await add.getByLabel("Day", { exact: true }).fill("2027-03-31");
  await expect(add.getByLabel("On", { exact: true }).locator("option:checked")).toHaveText("The first Monday");
  await add.getByLabel("Day", { exact: true }).fill("2027-03-01");
  await add.getByLabel("Unit").selectOption({ label: "year" });
  await expect(add.getByLabel("On", { exact: true }).locator("option")).toHaveText(["1 March"]);
  await add.getByLabel("Unit").selectOption({ label: "week" });
  for (const day of ["Mon", "Tue", "Wed"]) await add.getByText(day, { exact: true }).click();
  await expect(add.getByRole("checkbox", { checked: true })).toHaveCount(2);

  await add.getByLabel("Every").fill("0");
  await add.getByLabel("Ends").selectOption({ label: "After" });
  await add.getByLabel("Times").fill("5");
  await add.getByRole("button", { name: "Add task" }).click();
  await expect(add.getByText("Repeat every 1 to 99.")).toBeVisible();
  await shootBoth("planner-repeat-custom-error");
  await add.getByLabel("Every").fill("1");
  await shootBoth("planner-repeat-custom");
  await add.getByRole("button", { name: "Add task" }).click();

  // Mon 1, Tue 2, Wed 3, Tue 9 and Wed 10 March.
  const label = "Repeats: Weekly on Tuesday and Wednesday, until 10 March 2027";
  await expect(page.getByRole("listitem").filter({ hasText: "Stretch" })).toContainText(label);
  await shootBoth("planner-repeat-card");
  await page.getByRole("button", { name: "Next day" }).click();
  await expect.poll(titles).toEqual(["Stretch"]);

  // Edit this one only: the default.
  await menu("Stretch", "Edit");
  const edit = page.getByRole("dialog", { name: "Edit task" });
  await expect(edit.getByLabel("Repeat", { exact: true }).locator("option:checked")).toHaveText("Custom…");
  await expect(edit.getByLabel("End date")).toHaveValue("2027-03-10");
  await edit.getByLabel("Title").fill("Stretch more");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.getByRole("radio", { name: "This task" })).toBeFocused();
  await expect(edit.getByRole("radio", { name: "This task" })).toBeChecked();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect.poll(titles).toEqual(["Stretch more"]);
  await page.getByRole("button", { name: "Next day" }).click();
  await expect.poll(titles).toEqual(["Stretch"]);

  // This and following, by keyboard.
  await menu("Stretch", "Edit");
  await edit.getByLabel("Title").fill("Stretch longer");
  await page.keyboard.press("Enter");
  await expect(edit.getByRole("radio", { name: "This task" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(edit.getByRole("radio", { name: "This and following tasks" })).toBeChecked();
  await shootBoth("planner-repeat-scope");
  await page.keyboard.press("Enter");
  await expect.poll(titles).toEqual(["Stretch longer"]);

  // The calendar says it too.
  const weekOf = (start: string) =>
    page.evaluate(
      async (day) =>
        (await (await fetch(`/api/planner/tasks/week?start=${day}`)).json()).data
          .map((t: { localDay: string; title: string }) => `${t.localDay} ${t.title}`)
          .sort(),
      start
    );
  expect(await weekOf("2027-03-08")).toEqual(["2027-03-09 Stretch longer", "2027-03-10 Stretch longer"]);

  // A changed Repeat field says what it does and asks nothing.
  await menu("Stretch longer", "Edit");
  await edit.getByLabel("Repeat", { exact: true }).selectOption({ label: "Daily" });
  await expect(edit.getByText("Later open tasks will be replaced.")).toBeVisible();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toHaveCount(0);
  expect(await weekOf("2027-03-08")).toHaveLength(7);

  // Changing only the day of a preset still asks; the following ones move with it.
  await menu("Stretch longer", "Edit");
  await edit.getByLabel("Repeat", { exact: true }).selectOption({ label: "Weekly on Wednesday" });
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toHaveCount(0);
  await menu("Stretch longer", "Edit");
  await edit.getByLabel("Day", { exact: true }).fill("2027-03-04");
  await expect(edit.getByLabel("Repeat", { exact: true }).locator("option:checked")).toHaveText("Weekly on Thursday");
  await edit.getByRole("button", { name: "Save" }).click();
  await edit.getByRole("radio", { name: "This and following tasks" }).check();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toHaveCount(0);
  expect(await weekOf("2027-03-08")).toEqual(["2027-03-11 Stretch longer"]);

  await menu("Stretch longer", "Delete");
  const del = page.getByRole("dialog", { name: "Delete task" });
  await expect(del.getByRole("radio", { name: "This task" })).toBeChecked();
  await del.getByRole("radio", { name: "This and following tasks" }).check();
  await shootBoth("planner-repeat-delete");
  await del.getByRole("button", { name: "Delete tasks" }).click();
  await expect.poll(titles).toEqual([]);
  expect(await weekOf("2027-03-08")).toEqual([]);
  expect(await weekOf("2027-03-01")).toHaveLength(2);

  // A Custom monthly rule that ends on a date.
  await page.getByRole("button", { name: "+ Add task" }).click();
  await add.getByLabel("Title").fill("Pay rent");
  await add.getByLabel("Day", { exact: true }).fill("2027-03-01");
  await repeat.selectOption({ label: "Custom…" });
  await add.getByLabel("Unit").selectOption({ label: "month" });
  await add.getByLabel("On", { exact: true }).selectOption({ label: "The first Monday" });
  await add.getByLabel("Ends").selectOption({ label: "On a date" });
  await add.getByLabel("End date").fill("2027-05-31");
  await add.getByRole("button", { name: "Add task" }).click();
  const rent = page.getByRole("listitem").filter({ hasText: "Pay rent" });
  await expect(rent).toContainText("Repeats: Monthly on the first Monday, until 31 May 2027");
  expect(await weekOf("2027-04-05")).toEqual(["2027-04-05 Pay rent"]);

  // A day past that end is refused after the scope step, back in the form.
  await menu("Pay rent", "Edit");
  await edit.getByLabel("Day", { exact: true }).fill("2027-06-07");
  await edit.getByRole("button", { name: "Save" }).click();
  await edit.getByRole("radio", { name: "This and following tasks" }).check();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.locator("#task-recurrence-error")).toHaveText("The end date must be on or after the task's day.");
  await edit.getByLabel("Day", { exact: true }).fill("2027-03-01");

  await edit.getByLabel("Repeat", { exact: true }).selectOption({ label: "Does not repeat" });
  await expect(edit.getByText("Later open tasks will be removed.")).toBeVisible();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toHaveCount(0);
  await expect(rent).toBeVisible();
  await expect(rent).not.toContainText("Repeats:");
  expect(await weekOf("2027-04-05")).toEqual([]);

  // On a new day that is both the fourth and the last Monday, the other monthly preset is a change.
  await menu("Pay rent", "Edit");
  await edit.getByLabel("Repeat", { exact: true }).selectOption({ label: "Monthly on the first Monday" });
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toHaveCount(0);
  await menu("Pay rent", "Edit");
  await edit.getByLabel("Day", { exact: true }).fill("2027-02-22");
  await edit.getByLabel("Repeat", { exact: true }).selectOption({ label: "Monthly on the last Monday" });
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toHaveCount(0);
  await expect(rent).toContainText("Repeats: Monthly on the last Monday");
});

test("repeat: a Category with only a running rule offers move and delete", async ({ page }) => {
  const email = await register(page);
  const { id: userId } = await prisma.user.findUniqueOrThrow({ where: { email } });
  const study = await prisma.taskCategory.create({ data: { userId, name: "Study", color: "SKY" } });
  const other = await prisma.taskCategory.create({ data: { userId, name: "Other", color: "MINT" } });
  await prisma.taskSeries.create({
    data: {
      userId,
      categoryId: study.id,
      title: "Stretch",
      estimateMinutes: 10,
      rule: { freq: "DAILY", interval: 1 },
      // Tomorrow or later in every timezone, so the board creates no Task yet.
      startDay: new Date(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)),
    },
  });
  await page.goto("/planner");
  await page.getByRole("button", { name: "Categories" }).click();
  await page.getByRole("button", { name: "Options for Study" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Study" });
  await expect(dialog.getByText("This category has 1 repeat rule.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete tasks too" })).toBeVisible();
  await dialog.getByRole("button", { name: "Move tasks and delete category" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Options for Study" })).toHaveCount(0);
  expect((await prisma.taskSeries.findFirstOrThrow({ where: { userId } })).categoryId).toBe(other.id);
});

test("repeat: the calendar labels a repeating block and chip, and a one-off asks nothing", async ({ page }) => {
  const email = await register(page);
  const { id: userId } = await prisma.user.findUniqueOrThrow({ where: { email } });
  const category = await prisma.taskCategory.create({ data: { userId, name: "Study", color: "SKY" } });
  await page.goto("/planner");
  await page.evaluate(async (categoryId) => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const localDay = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const recurrence = { rule: { freq: "DAILY", interval: 1 } };
    for (const extra of [
      { title: "Read", startTime: "08:00", estimateMinutes: 90, recurrence },
      { title: "Stretch", estimateMinutes: 10, recurrence },
      { title: "Call home", estimateMinutes: 10 },
    ]) {
      await fetch("/api/planner/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId, localDay, ...extra }),
      });
    }
  }, category.id);
  await page.reload();

  await page.getByRole("button", { name: "Options for Call home" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit task" });
  await edit.getByLabel("Title").fill("Call mum");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toHaveCount(0);
  await page.getByRole("button", { name: "Options for Call mum" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByRole("dialog", { name: "Delete task" }).getByRole("radio")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Categories" }).click();
  await page.getByRole("button", { name: "Options for Study" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByText("This category has 3 tasks and 2 repeat rules.")).toBeVisible();
  await shoot(page, "planner-repeat-category-delete");

  await page.goto("/planner/calendar");
  await expect(page.getByRole("group", { name: /^Read, .* 08:00 to .*, repeats: Daily$/ }).first()).toBeVisible();
  await expect(page.getByRole("group", { name: /^Stretch, .*no start time.*, repeats: Daily$/ }).first()).toBeVisible();
  await expect(page.getByRole("group", { name: /^Call mum, .*Study$/ })).toBeVisible();
  await shoot(page, "planner-repeat-calendar-1280");
  await page.setViewportSize({ width: 390, height: 844 });
  await shoot(page, "planner-repeat-calendar-390");
});
