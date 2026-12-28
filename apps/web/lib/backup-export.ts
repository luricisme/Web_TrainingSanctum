import { prisma } from "@training-sanctum/db";
import { BACKUP_VERSION, parseMusicTrack, parsePomodoroSettings, type BackupExport, type RecurrenceRule } from "@training-sanctum/domain";

const iso = (d: Date) => d.toISOString();
const day = (d: Date) => d.toISOString().slice(0, 10);
const byCreated = [{ createdAt: "asc" as const }, { id: "asc" as const }];

/**
 * Story 5.2: the full backup payload for one user, or null when the user does
 * not exist. Read-only; one transaction so the file is a consistent snapshot.
 * Every query is scoped by `userId`; no auth, role or disabled data is read.
 */
export async function buildBackupExport(userId: string): Promise<BackupExport | null> {
  const [user, classes, members, memberships, folders, flashcards, cards, days, xpEvents, categories, series, tasks, sessions] = await prisma.$transaction([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        studyDirections: true,
        timezone: true,
        cultivationXp: true,
        cultivationSettledThrough: true,
        pomodoroSettings: true,
      },
    }),
    prisma.class.findMany({ where: { userId }, orderBy: byCreated }),
    prisma.classMember.findMany({
      where: { class: { userId } },
      select: { classId: true, user: { select: { email: true } } },
    }),
    prisma.classMember.findMany({
      where: { userId },
      select: { class: { select: { name: true, user: { select: { email: true } } } } },
    }),
    prisma.folder.findMany({ where: { userId }, orderBy: byCreated }),
    prisma.flashcard.findMany({ where: { userId }, orderBy: byCreated }),
    prisma.card.findMany({
      where: { userId },
      orderBy: byCreated,
      include: { schedulingRecords: { where: { userId }, orderBy: [{ direction: "asc" }] } },
    }),
    prisma.cultivationDay.findMany({ where: { userId }, orderBy: byCreated }),
    prisma.xpEvent.findMany({ where: { userId }, orderBy: byCreated }),
    prisma.taskCategory.findMany({ where: { userId }, orderBy: byCreated }),
    prisma.taskSeries.findMany({ where: { userId }, orderBy: byCreated }),
    prisma.task.findMany({ where: { userId }, orderBy: byCreated }),
    prisma.pomodoroSession.findMany({ where: { userId }, orderBy: [{ startedAt: "asc" }, { id: "asc" }] }),
  ], { isolationLevel: "RepeatableRead" });
  if (!user) return null;

  const membersByClass = new Map<string, string[]>();
  for (const m of members) {
    const list = membersByClass.get(m.classId);
    if (list) list.push(m.user.email);
    else membersByClass.set(m.classId, [m.user.email]);
  }
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const sharedClasses = memberships
    .map((m) => ({ name: m.class.name, ownerEmail: m.class.user.email }))
    .sort((a, b) => cmp(a.name, b.name) || cmp(a.ownerEmail, b.ownerEmail));

  return {
    version: BACKUP_VERSION,
    exportedAt: iso(new Date()),
    user: {
      id: user.id,
      email: user.email,
      studyDirections: user.studyDirections,
      timezone: user.timezone,
    },
    classes: classes.map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color,
      members: (membersByClass.get(c.id) ?? []).sort(cmp),
      createdAt: iso(c.createdAt),
      updatedAt: iso(c.updatedAt),
    })),
    sharedClasses,
    folders: folders.map((f) => ({
      id: f.id,
      classId: f.classId,
      name: f.name,
      isUnsorted: f.isUnsorted,
      createdAt: iso(f.createdAt),
      updatedAt: iso(f.updatedAt),
    })),
    flashcards: flashcards.map((f) => ({
      id: f.id,
      folderId: f.folderId,
      name: f.name,
      createdAt: iso(f.createdAt),
      updatedAt: iso(f.updatedAt),
    })),
    cards: cards.map((c) => ({
      id: c.id,
      flashcardId: c.flashcardId,
      term: c.term,
      definition: c.definition,
      example: c.example,
      context: c.context,
      partOfSpeech: c.partOfSpeech,
      createdAt: iso(c.createdAt),
      updatedAt: iso(c.updatedAt),
      schedulingRecords: c.schedulingRecords.map((r) => ({
        id: r.id,
        direction: r.direction,
        interval: r.interval,
        repetitions: r.repetitions,
        easeFactor: r.easeFactor,
        nextReviewDate: iso(r.nextReviewDate),
        firstGradedAt: r.firstGradedAt ? iso(r.firstGradedAt) : null,
        createdAt: iso(r.createdAt),
        updatedAt: iso(r.updatedAt),
      })),
    })),
    cultivation: {
      xp: user.cultivationXp,
      settledThrough: user.cultivationSettledThrough ? day(user.cultivationSettledThrough) : null,
      days: days.map((d) => ({
        id: d.id,
        localDay: day(d.localDay),
        quests: d.quests as BackupExport["cultivation"]["days"][number]["quests"],
        createdAt: iso(d.createdAt),
        updatedAt: iso(d.updatedAt),
      })),
      xpEvents: xpEvents.map((e) => ({
        id: e.id,
        localDay: day(e.localDay),
        questKind: e.questKind,
        delta: e.delta,
        reason: e.reason,
        createdAt: iso(e.createdAt),
      })),
    },
    planner: {
      settings: parsePomodoroSettings(user.pomodoroSettings),
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        musicTrack: parseMusicTrack(c.musicTrack),
        createdAt: iso(c.createdAt),
        updatedAt: iso(c.updatedAt),
      })),
      series: series.map((s) => ({
        id: s.id,
        categoryId: s.categoryId,
        title: s.title,
        note: s.note,
        rule: s.rule as RecurrenceRule,
        startDay: day(s.startDay),
        endDay: s.endDay ? day(s.endDay) : null,
        startTime: s.startTime,
        estimateMinutes: s.estimateMinutes,
        musicTrack: parseMusicTrack(s.musicTrack),
        skippedDays: s.skippedDays.map(day),
        createdAt: iso(s.createdAt),
        updatedAt: iso(s.updatedAt),
      })),
      tasks: tasks.map((t) => ({
        id: t.id,
        categoryId: t.categoryId,
        seriesId: t.seriesId,
        seriesDay: t.seriesDay ? day(t.seriesDay) : null,
        title: t.title,
        note: t.note,
        localDay: day(t.localDay),
        startAt: t.startAt ? iso(t.startAt) : null,
        estimateMinutes: t.estimateMinutes,
        done: t.done,
        inProgress: t.inProgress,
        xpAwardedAt: t.xpAwardedAt ? iso(t.xpAwardedAt) : null,
        loggedMinutes: t.loggedMinutes,
        musicTrack: parseMusicTrack(t.musicTrack),
        sortOrder: t.sortOrder,
        createdAt: iso(t.createdAt),
        updatedAt: iso(t.updatedAt),
      })),
      sessions: sessions.map((s) => ({
        id: s.id,
        taskId: s.taskId,
        kind: s.kind,
        plannedMinutes: s.plannedMinutes,
        actualMinutes: s.actualMinutes,
        startedAt: iso(s.startedAt),
        endedAt: s.endedAt ? iso(s.endedAt) : null,
        overrun: s.overrun,
      })),
    },
  };
}
