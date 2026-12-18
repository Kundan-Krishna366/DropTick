import type { Prisma } from "@/generated/prisma/client";
import { ApplicationError } from "@/lib/api/application-error";
import { getPrismaClient } from "@/lib/db/prisma";
import { closestNode, metres, nodes, roadPath, type Coordinate } from "@/modules/simulation/roads";

type Rider = {
  id: string;
  name: string;
  currentLatitude: number | null;
  currentLongitude: number | null;
};

function conflict(message: string): never {
  throw new ApplicationError(message, "RESCUE_CONFLICT", 409);
}

function estimate(rider: Rider, end: number, speed: number) {
  if (rider.currentLatitude === null || rider.currentLongitude === null) return null;
  const origin: Coordinate = [rider.currentLatitude, rider.currentLongitude];
  const route = roadPath(closestNode(origin), end);
  if (!route.length) return null;

  let distance = 0;
  let previous = origin;
  for (const index of route) {
    distance += metres(previous, nodes[index]);
    previous = nodes[index];
  }
  return {
    id: rider.id,
    name: rider.name,
    metres: Math.round(distance),
    seconds: Math.ceil((distance * 3.6) / speed),
  };
}

async function compare(tx: Prisma.TransactionClient, assignmentId: string) {
  const assignment = await tx.assignment.findUnique({
    where: { id: assignmentId },
    include: { request: true, agent: true },
  });
  if (!assignment) throw new ApplicationError("Assignment not found", "ASSIGNMENT_NOT_FOUND", 404);
  const { request, agent } = assignment;
  if (
    assignment.status !== "ACTIVE" ||
    request.status !== "ASSIGNED" ||
    !request.storeName ||
    request.pickupLatitude === null ||
    request.pickupLongitude === null
  ) {
    conflict("Rescue is only available before warehouse pickup.");
  }

  const [simulation] = await tx.$queryRaw<{ speed: number }[]>`
    SELECT (config->>'speedKmh')::float8 AS speed FROM "Simulation" WHERE "fleetId"=${request.fleetId}`;
  const speed = simulation?.speed ?? 20;
  if (speed <= 0) conflict("Set a positive rider speed to compare travel times.");
  const end = closestNode([request.pickupLatitude, request.pickupLongitude]);
  const current = estimate(agent, end, speed);
  if (!current) conflict("The current rider is outside the mapped streets.");

  const radius = Number(
    process.env.DISPATCH_MAX_RADIUS_KM ?? Math.max(Number(process.env.DISPATCH_RADIUS_KM ?? 1.5), 3),
  );
  if (!Number.isFinite(radius) || radius <= 0) throw new Error("Invalid dispatch radius");
  const candidates = await tx.$queryRaw<(Rider & { distanceKm: number })[]>`
    SELECT a.id, a.name, a."currentLatitude", a."currentLongitude",
      ST_Distance(a.location,r.pickup)/1000 AS "distanceKm"
    FROM "Agent" a JOIN "DeliveryRequest" r ON r.id=${request.id}
    WHERE a."fleetId"=r."fleetId" AND a.status='AVAILABLE' AND a.id<>${agent.id}
      AND ST_DWithin(a.location,r.pickup,${radius * 1000})
      AND NOT EXISTS (SELECT 1 FROM "Assignment" t WHERE t."agentId"=a.id AND t.status='ACTIVE')
    ORDER BY a.location <-> r.pickup, a.id LIMIT 8`;

  const options = candidates.flatMap((candidate) => {
    const trip = estimate(candidate, end, speed);
    return trip ? [{ ...trip, distanceKm: candidate.distanceKm }] : [];
  });
  const backup = options.sort((a, b) => a.seconds - b.seconds)[0] ?? null;
  const saved = backup ? current.seconds - backup.seconds : 0;
  return {
    requestId: request.id,
    store: request.storeName,
    current,
    backup,
    speed,
    compared: options.length,
    saved,
    recommended: saved >= 60,
  };
}

export type RescuePlan = Awaited<ReturnType<typeof compare>>;

export function previewRescue(id: string) {
  return getPrismaClient().$transaction((tx) => compare(tx, id), { isolationLevel: "RepeatableRead" });
}

export function confirmRescue(id: string, backupId: string) {
  return getPrismaClient().$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT s.id FROM "Simulation" s JOIN "DeliveryRequest" r ON s."fleetId"=r."fleetId"
      JOIN "Assignment" a ON r.id=a."requestId" WHERE a.id=${id} FOR UPDATE OF s`;
    const [locked] = await tx.$queryRaw<{ agentId: string; requestId: string }[]>`
      SELECT "agentId","requestId" FROM "Assignment" WHERE id=${id} AND status='ACTIVE' FOR UPDATE`;
    if (!locked) conflict("The assignment has changed. Refresh the queue.");
    await tx.$queryRaw`SELECT id FROM "DeliveryRequest" WHERE id=${locked.requestId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Agent" WHERE id IN (${locked.agentId},${backupId})
      AND "fleetId"=(SELECT "fleetId" FROM "DeliveryRequest" WHERE id=${locked.requestId}) ORDER BY id FOR UPDATE`;

    const plan = await compare(tx, id);
    if (!plan.recommended || plan.backup?.id !== backupId) {
      conflict("The backup or time saving changed. Compare riders again.");
    }
    await tx.assignment.update({ where: { id }, data: { status: "CANCELLED" } });
    await tx.deliveryRequest.update({
      where: { id: locked.requestId },
      data: { updatedAt: new Date() },
    });
    await tx.agent.update({ where: { id: locked.agentId }, data: { status: "AVAILABLE" } });
    await tx.agent.update({ where: { id: backupId }, data: { status: "BUSY" } });
    const replacement = await tx.assignment.create({
      data: {
        requestId: locked.requestId,
        agentId: backupId,
        distanceKm: plan.backup.distanceKm,
        status: "ACTIVE",
      },
    });
    return { assignmentId: replacement.id, rider: plan.backup.name, saved: plan.saved };
  });
}
