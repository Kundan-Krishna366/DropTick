import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPrismaClient } from "@/lib/db/prisma";
import { updateRequestStatus } from "@/modules/requests/request.service";
import { confirmRescue, previewRescue } from "./rescue";

describe.skipIf(!process.env.TEST_DATABASE_URL)("pickup rescue", () => {
  let db: ReturnType<typeof getPrismaClient>;
  const fleets: string[] = [];
  beforeAll(() => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    if (url.pathname !== "/opsfleet_test") throw new Error("Use opsfleet_test");
    process.env.DATABASE_URL = url.href;
    db = getPrismaClient();
  });
  afterAll(async () => {
    await db.fleet.deleteMany({ where: { id: { in: fleets } } });
    await db.$disconnect();
  });
  async function fixture() {
    const fleet = await db.fleet.create({ data: { name: "Pickup rescue test" } });
    fleets.push(fleet.id);
    const rider = (name: string, latitude: number, busy: boolean) =>
      db.agent.create({
        data: {
          fleetId: fleet.id,
          name,
          email: name + fleet.id + "@example.test",
          status: busy ? "BUSY" : "AVAILABLE",
          currentLatitude: latitude,
          currentLongitude: 77.322019,
        },
      });
    const backup = await rider("Backup", 28.3972251, false);
    async function pickup(name: string) {
      const current = await rider(name, 28.405, true);
      const request = await db.deliveryRequest.create({
        data: {
          fleetId: fleet.id,
          storeName: "Sector 15",
          pickupLatitude: 28.3972251,
          pickupLongitude: 77.322019,
          status: "ASSIGNED",
        },
      });
      return db.assignment.create({
        data: { agentId: current.id, requestId: request.id, status: "ACTIVE" },
      });
    }
    return { backup, pickup };
  }

  it("keeps exactly one active rider and rejects stale confirmations", async () => {
    const { backup, pickup } = await fixture();
    const first = await pickup("First");
    const plan = await previewRescue(first.id);
    expect(plan.recommended).toBe(true);
    expect(plan.backup?.id).toBe(backup.id);
    const result = await confirmRescue(first.id, backup.id);
    await expect(confirmRescue(first.id, backup.id)).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      updateRequestStatus(first.requestId, { status: "IN_PROGRESS", assignmentId: first.id }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(
      await db.assignment.findMany({ where: { requestId: first.requestId, status: "ACTIVE" } }),
    ).toMatchObject([{ id: result.assignmentId, agentId: backup.id }]);
    expect(await db.agent.findUnique({ where: { id: first.agentId } })).toMatchObject({
      status: "AVAILABLE",
    });
    expect(await db.agent.findUnique({ where: { id: backup.id } })).toMatchObject({ status: "BUSY" });
    expect(await db.deliveryRequest.findUnique({ where: { id: first.requestId } })).toMatchObject({
      status: "ASSIGNED",
    });
    await expect(confirmRescue(result.assignmentId, first.agentId)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("prevents cross-fleet changes and switches after pickup", async () => {
    const { backup, pickup } = await fixture();
    const other = await fixture();
    const first = await pickup("First");
    await expect(confirmRescue(first.id, other.backup.id)).rejects.toMatchObject({ statusCode: 409 });
    await updateRequestStatus(first.requestId, { status: "IN_PROGRESS", assignmentId: first.id });
    await expect(confirmRescue(first.id, backup.id)).rejects.toMatchObject({ statusCode: 409 });
    expect(await db.assignment.findUnique({ where: { id: first.id } })).toMatchObject({
      status: "ACTIVE",
    });
  });

  it("only reserves a contested backup once", async () => {
    const { backup, pickup } = await fixture();
    const attempts = await Promise.all([pickup("First"), pickup("Second")]);
    const outcomes = await Promise.allSettled(attempts.map((row) => confirmRescue(row.id, backup.id)));
    expect(outcomes.filter((row) => row.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.find((row) => row.status === "rejected")).toMatchObject({
      reason: { statusCode: 409 },
    });
    expect(await db.assignment.count({ where: { agentId: backup.id, status: "ACTIVE" } })).toBe(1);
  });
});
