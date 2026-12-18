import { z } from "zod";
import { ApplicationError } from "@/lib/api/application-error";
import { getPrismaClient } from "@/lib/db/prisma";
import { locationSchema, recordLocation, type Location } from "./store";

export const batchSchema = z.strictObject({ updates: z.array(locationSchema).min(1).max(500) });

export async function ingestLocations(updates: Location[]) {
  const agents = await getPrismaClient().agent.findMany({
    where: { id: { in: updates.map(update => update.agentId) } },
    select: { id: true, fleetId: true },
  });
  const fleets = new Map(agents.map(agent => [agent.id, agent.fleetId]));
  if (updates.some(update => !fleets.has(update.agentId))) {
    throw new ApplicationError("Unknown location agent", "AGENT_NOT_FOUND", 404);
  }
  return Promise.all(updates.map(async update => ({
    agentId: update.agentId,
    accepted: await recordLocation(fleets.get(update.agentId)!, update),
  })));
}
