-- Story 8.5 (AD-20): repeating Tasks. Additive, no backfill: existing Tasks do not repeat.
-- CreateTable
CREATE TABLE "task_series" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "rule" JSONB NOT NULL,
    "startDay" DATE NOT NULL,
    "endDay" DATE,
    "startTime" TEXT,
    "estimateMinutes" INTEGER NOT NULL,
    "musicTrack" JSONB,
    "skippedDays" DATE[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "task_series_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN "seriesDay" DATE,
ADD COLUMN "seriesId" TEXT;

-- CreateIndex
CREATE INDEX "task_series_userId_idx" ON "task_series"("userId");

-- CreateIndex
CREATE INDEX "task_series_categoryId_idx" ON "task_series"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_seriesId_seriesDay_key" ON "tasks"("seriesId", "seriesDay");

-- AddForeignKey
ALTER TABLE "task_series" ADD CONSTRAINT "task_series_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_series" ADD CONSTRAINT "task_series_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "task_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "task_series"("id") ON DELETE SET NULL ON UPDATE CASCADE;
