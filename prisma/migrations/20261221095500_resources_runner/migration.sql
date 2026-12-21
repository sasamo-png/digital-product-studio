CREATE TABLE "Resource" (
 "id" TEXT PRIMARY KEY,
 "kind" TEXT NOT NULL,
 "title" TEXT NOT NULL,
 "body" TEXT NOT NULL,
 "category" TEXT NOT NULL,
 "source" TEXT NOT NULL,
 "example" TEXT NOT NULL
);
CREATE TABLE "AutomationRun" (
 "id" TEXT PRIMARY KEY,
 "flow" TEXT NOT NULL,
 "title" TEXT NOT NULL,
 "scheduled" TIMESTAMP(3) NOT NULL,
 "started" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updated" TIMESTAMP(3) NOT NULL,
 "status" TEXT NOT NULL,
 "detail" TEXT NOT NULL
);
CREATE UNIQUE INDEX "AutomationRun_flow_scheduled_key" ON "AutomationRun"("flow","scheduled");
CREATE INDEX "AutomationRun_started_idx" ON "AutomationRun"("started");
CREATE TABLE "AutomationConfig" (
 "id" TEXT PRIMARY KEY,
 "value" TEXT NOT NULL,
 "updated" TIMESTAMP(3) NOT NULL
);
