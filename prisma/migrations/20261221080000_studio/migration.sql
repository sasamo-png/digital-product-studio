CREATE TABLE "StudioItem" (
  "id" TEXT PRIMARY KEY,
  "kind" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "StudioItem_kind_updatedAt_idx" ON "StudioItem"("kind","updatedAt");
