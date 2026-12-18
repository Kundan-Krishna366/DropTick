import { getPrismaClient } from "@/lib/db/prisma";
import { locationSchema, recordLocation } from "./store";

export async function restoreFleetLocations(fleetId: string, cutoff: number) {
  const snapshots = await getPrismaClient().agent.findMany({
    where: { fleetId, lastSeenAt: { gt: new Date(cutoff) } },
    select: { id: true, currentLatitude: true, currentLongitude: true, lastSeenAt: true },
  });
  for (const snapshot of snapshots) {
    const point = locationSchema.safeParse({
      agentId: snapshot.id,
      latitude: snapshot.currentLatitude,
      longitude: snapshot.currentLongitude,
      timestamp: snapshot.lastSeenAt?.toISOString(),
    });
    if (point.success) await recordLocation(fleetId, point.data);
  }
}
