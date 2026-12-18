import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { expireLocations, nearbyAgents, recordLocation, redis } from "./store";

it.skipIf(!process.env.TEST_REDIS_URL)("indexes fresh locations and preserves timestamp order after expiry", async () => {
  process.env.REDIS_URL = process.env.TEST_REDIS_URL;
  const fleet = randomUUID();
  const update = { agentId: "agent", latitude: 12, longitude: 77, timestamp: new Date().toISOString() };
  try {
    expect(await recordLocation(fleet,update)).toBe(true);
    expect(await nearbyAgents(fleet,12,77,1)).toEqual(["agent"]);
    expect(await expireLocations(fleet,Date.now())).toEqual(["agent"]);
    expect(await nearbyAgents(fleet,12,77,1)).toEqual([]);
    expect(await recordLocation(fleet,update)).toBe(false);
  } finally {
    await redis().del(...["geo","heartbeat","latest","timestamps"].map(suffix => `opsfleet:{${fleet}}:${suffix}`));
    await redis().quit();
  }
});
