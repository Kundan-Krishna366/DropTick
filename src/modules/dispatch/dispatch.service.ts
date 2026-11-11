import { Prisma } from "@/generated/prisma/client";
import { ApplicationError } from "@/lib/api/application-error";
import { getPrismaClient } from "@/lib/db/prisma";
import type { DispatchInput } from "./dispatch.schema";
import { rankCandidates, type DispatchCandidate } from "./candidate-selection";

type DispatchOutcome = {
  requestId: string;
  assignmentId: string;
  agentId: string;
  distanceKm: number;
  assignmentStatus: "ACTIVE";
  result: "DISPATCHED";
};

type TransactionOutcome = DispatchOutcome | { noEligible: true; requestId: string };

type DispatchRequestRow = {
  id: string;
  fleetId: string;
  status: string;
  pickupLatitude: number | null;
  pickupLongitude: number | null;
};

const MAX_CANDIDATE_RETRIES = 3;

async function findCandidates(
  transaction: Prisma.TransactionClient,
  fleetId: string,
): Promise<DispatchCandidate[]> {
  return transaction.$queryRaw<DispatchCandidate[]>`
    SELECT a."id", a."currentLatitude" AS "latitude", a."currentLongitude" AS "longitude"
    FROM "Agent" a
    WHERE a."fleetId" = ${fleetId}
      AND a."status" = 'AVAILABLE'
      AND a."currentLatitude" IS NOT NULL
      AND a."currentLongitude" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM "Assignment" active_assignment
        WHERE active_assignment."agentId" = a."id"
          AND active_assignment."status" = 'ACTIVE'
      )
    ORDER BY a."id"
  `;
}

function noEligibleAgent(requestId: string): never {
  throw new ApplicationError("No eligible agent is available for dispatch", "NO_ELIGIBLE_AGENT", 409, [{ requestId }]);
}

async function getStoredOutcome(key: string, requestId: string) {
  const stored = await getPrismaClient().dispatchIdempotency.findUnique({ where: { key } });
  if (!stored) return undefined;
  if (stored.requestId !== requestId) {
    throw new ApplicationError("Idempotency key is already associated with another request", "RESOURCE_CONFLICT", 409);
  }
  if (stored.resultCode === "NO_ELIGIBLE_AGENT") noEligibleAgent(requestId);
  if (!stored.assignmentId || !stored.selectedAgentId || stored.distanceKm === null) {
    throw new ApplicationError("Dispatch operation is still in progress", "RESOURCE_CONFLICT", 409);
  }
  return {
    requestId,
    assignmentId: stored.assignmentId,
    agentId: stored.selectedAgentId,
    distanceKm: stored.distanceKm,
    assignmentStatus: "ACTIVE" as const,
    result: "DISPATCHED" as const,
  } satisfies DispatchOutcome;
}

export async function dispatchRequest(input: DispatchInput, idempotencyKey: string) {
  const existing = await getStoredOutcome(idempotencyKey, input.requestId);
  if (existing) return existing;

  try {
    const outcome = await getPrismaClient().$transaction(async (transaction): Promise<TransactionOutcome> => {
      await transaction.dispatchIdempotency.create({
        data: { key: idempotencyKey, requestId: input.requestId, resultCode: "PROCESSING" },
      });

      const requestRows = await transaction.$queryRaw<DispatchRequestRow[]>`
        SELECT "id", "fleetId", "status", "pickupLatitude", "pickupLongitude"
        FROM "DeliveryRequest"
        WHERE "id" = ${input.requestId}
        FOR UPDATE
      `;
      const request = requestRows[0];
      if (!request) throw new ApplicationError("Delivery request not found", "REQUEST_NOT_FOUND", 404);
      if (request.status !== "PENDING") {
        throw new ApplicationError("Delivery request is not eligible for dispatch", "INVALID_STATUS_TRANSITION", 409);
      }
      if (request.pickupLatitude === null || request.pickupLongitude === null) {
        throw new ApplicationError("Delivery request requires pickup coordinates for dispatch", "VALIDATION_ERROR", 400);
      }

      for (let attempt = 0; attempt < MAX_CANDIDATE_RETRIES; attempt += 1) {
        const candidates = rankCandidates(await findCandidates(transaction, request.fleetId), request.pickupLatitude, request.pickupLongitude);
        const candidate = candidates[0];
        if (!candidate) {
          await transaction.dispatchIdempotency.update({ where: { key: idempotencyKey }, data: { resultCode: "NO_ELIGIBLE_AGENT" } });
          return { noEligible: true, requestId: input.requestId } satisfies TransactionOutcome;
        }

        const lockedAgent = await transaction.$queryRaw<{ id: string; status: string }[]>`
          SELECT "id", "status" FROM "Agent" WHERE "id" = ${candidate.id} FOR UPDATE
        `;
        const activeAssignment = await transaction.assignment.count({ where: { agentId: candidate.id, status: "ACTIVE" } });
        if (!lockedAgent[0] || lockedAgent[0].status !== "AVAILABLE" || activeAssignment > 0) continue;

        const assignment = await transaction.assignment.create({
          data: { agentId: candidate.id, requestId: input.requestId, status: "ACTIVE", distanceKm: candidate.distanceKm },
        });
        await transaction.agent.update({ where: { id: candidate.id }, data: { status: "BUSY" } });
        await transaction.deliveryRequest.update({ where: { id: input.requestId }, data: { status: "ASSIGNED" } });
        await transaction.dispatchIdempotency.update({
          where: { key: idempotencyKey },
          data: { resultCode: "DISPATCHED", assignmentId: assignment.id, selectedAgentId: candidate.id, distanceKm: candidate.distanceKm },
        });

        return {
          requestId: input.requestId,
          assignmentId: assignment.id,
          agentId: candidate.id,
          distanceKm: candidate.distanceKm,
          assignmentStatus: "ACTIVE" as const,
          result: "DISPATCHED" as const,
        } satisfies DispatchOutcome;
      }

      await transaction.dispatchIdempotency.update({ where: { key: idempotencyKey }, data: { resultCode: "NO_ELIGIBLE_AGENT" } });
      return { noEligible: true, requestId: input.requestId } satisfies TransactionOutcome;
    });
    if ("noEligible" in outcome) noEligibleAgent(outcome.requestId);
    return outcome;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const stored = await getStoredOutcome(idempotencyKey, input.requestId);
      if (stored) return stored;
    }
    throw error;
  }
}

export async function getDispatch(requestId: string) {
  const request = await getPrismaClient().deliveryRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      status: true,
      pickupLatitude: true,
      pickupLongitude: true,
      fleet: { select: { id: true, name: true } },
      assignments: {
        orderBy: { createdAt: "desc" },
        select: { id: true, status: true, distanceKm: true, createdAt: true, updatedAt: true, agent: { select: { id: true, name: true, email: true, status: true } } },
      },
    },
  });
  if (!request) throw new ApplicationError("Delivery request not found", "REQUEST_NOT_FOUND", 404);
  return { ...request, activeAssignment: request.assignments.find((assignment) => assignment.status === "ACTIVE") ?? null };
}
