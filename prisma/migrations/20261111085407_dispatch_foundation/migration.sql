-- AlterTable
ALTER TABLE "Agent" ADD COLUMN     "currentLatitude" DOUBLE PRECISION,
ADD COLUMN     "currentLongitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "distanceKm" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "DeliveryRequest" ADD COLUMN     "pickupLatitude" DOUBLE PRECISION,
ADD COLUMN     "pickupLongitude" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "DispatchIdempotency" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "assignmentId" TEXT,
    "resultCode" TEXT NOT NULL,
    "selectedAgentId" TEXT,
    "distanceKm" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DispatchIdempotency_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DispatchIdempotency_key_key" ON "DispatchIdempotency"("key");

-- CreateIndex
CREATE UNIQUE INDEX "DispatchIdempotency_assignmentId_key" ON "DispatchIdempotency"("assignmentId");

-- CreateIndex
CREATE INDEX "DispatchIdempotency_requestId_idx" ON "DispatchIdempotency"("requestId");

-- AddForeignKey
ALTER TABLE "DispatchIdempotency" ADD CONSTRAINT "DispatchIdempotency_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "DeliveryRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchIdempotency" ADD CONSTRAINT "DispatchIdempotency_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "Assignment_active_agent_unique"
ON "Assignment" ("agentId")
WHERE "status" = 'ACTIVE';

CREATE UNIQUE INDEX "Assignment_active_request_unique"
ON "Assignment" ("requestId")
WHERE "status" = 'ACTIVE';
