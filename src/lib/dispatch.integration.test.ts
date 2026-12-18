import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getPrismaClient } from "@/lib/db/prisma";
import { dispatchRequest, getDispatch } from "@/modules/dispatch/dispatch.service";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const integration = testDatabaseUrl ? describe : describe.skip;

integration("dispatch engine", () => {
  let prisma: ReturnType<typeof getPrismaClient>;
  const fleetIds: string[] = [];

  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    prisma = getPrismaClient();
    await prisma.$connect();
  });

  afterAll(async () => {
    for (const fleetId of fleetIds) await prisma.fleet.delete({ where: { id: fleetId } });
    await prisma.$disconnect();
  });

  async function createFleetWithAgents() {
    const suffix = `${Date.now()}-${Math.random()}`;
    const fleet = await prisma.fleet.create({ data: { name: `Dispatch Fleet ${suffix}` } });
    fleetIds.push(fleet.id);
    const agents = await prisma.agent.createManyAndReturn({
      data: [
        { name: "Nearest", email: `nearest-${suffix}@example.com`, fleetId: fleet.id, status: "AVAILABLE", currentLatitude: 0, currentLongitude: 0.01 },
        { name: "Farther", email: `farther-${suffix}@example.com`, fleetId: fleet.id, status: "AVAILABLE", currentLatitude: 0, currentLongitude: 1 },
        { name: "No Coordinates", email: `no-coordinates-${suffix}@example.com`, fleetId: fleet.id, status: "AVAILABLE" },
        { name: "Offline", email: `offline-${suffix}@example.com`, fleetId: fleet.id, status: "OFFLINE", currentLatitude: 0, currentLongitude: 0.01 },
      ],
    });
    return { fleet, agents };
  }

  it("dispatches to the nearest eligible agent and is idempotent", async () => {
    const { fleet, agents } = await createFleetWithAgents();
    const request = await prisma.deliveryRequest.create({ data: { fleetId: fleet.id, pickupLatitude: 0, pickupLongitude: 0 } });

    const first = await dispatchRequest({ requestId: request.id }, "dispatch-success-key");
    const retry = await dispatchRequest({ requestId: request.id }, "dispatch-success-key");
    const selected = agents.find((agent) => agent.name === "Nearest");

    expect(first).toEqual(retry);
    expect(first.agentId).toBe(selected?.id);
    expect((await prisma.agent.findUniqueOrThrow({ where: { id: first.agentId } })).status).toBe("BUSY");
    expect((await prisma.deliveryRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe("ASSIGNED");
    expect((await prisma.assignment.count({ where: { requestId: request.id, status: "ACTIVE" } }))).toBe(1);
    expect((await getDispatch(request.id)).activeAssignment?.id).toBe(first.assignmentId);
  });

  it("expands a bounded search when the initial radius has no eligible agents", async () => {
    const {fleet,agents}=await createFleetWithAgents();
    const request=await prisma.deliveryRequest.create({data:{fleetId:fleet.id,pickupLatitude:0,pickupLongitude:0}});
    vi.stubEnv("DISPATCH_RADIUS_KM","0.2");
    vi.stubEnv("DISPATCH_MAX_RADIUS_KM","1");
    try {
      await expect(dispatchRequest({requestId:request.id},"bounded-radius")).rejects.toMatchObject({code:"NO_ELIGIBLE_AGENT"});
      vi.stubEnv("DISPATCH_MAX_RADIUS_KM","2");
      const result=await dispatchRequest({requestId:request.id},"expanded-radius");
      expect(result.agentId).toBe(agents.find(agent=>agent.name==="Nearest")?.id);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("returns 404 for an unknown request", async () => {
    await expect(dispatchRequest({ requestId: "missing-request" }, "missing-request-key"))
      .rejects.toMatchObject({ code: "REQUEST_NOT_FOUND", statusCode: 404 });
  });

  it("serializes simultaneous retries for the same request and key", async () => {
    const { fleet } = await createFleetWithAgents();
    const request = await prisma.deliveryRequest.create({ data: { fleetId: fleet.id, pickupLatitude: 0, pickupLongitude: 0 } });
    const results = await Promise.all(Array.from({ length: 4 }, () =>
      dispatchRequest({ requestId: request.id }, request.id)));
    expect(new Set(results.map(result => result.assignmentId)).size).toBe(1);
    expect(await prisma.assignment.count({ where: { requestId: request.id } })).toBe(1);
  });

  it("rejects reuse of an idempotency key for another request", async () => {
    const { fleet } = await createFleetWithAgents();
    const firstRequest = await prisma.deliveryRequest.create({ data: { fleetId: fleet.id, pickupLatitude: 0, pickupLongitude: 0 } });
    const secondRequest = await prisma.deliveryRequest.create({ data: { fleetId: fleet.id, pickupLatitude: 0, pickupLongitude: 0 } });
    await dispatchRequest({ requestId: firstRequest.id }, "dispatch-reused-key");

    await expect(dispatchRequest({ requestId: secondRequest.id }, "dispatch-reused-key")).rejects.toMatchObject({ code: "RESOURCE_CONFLICT" });
  });

  it("leaves a request pending when no eligible agent exists", async () => {
    const fleet = await prisma.fleet.create({ data: { name: `No Agent Fleet ${Date.now()}` } });
    fleetIds.push(fleet.id);
    const request = await prisma.deliveryRequest.create({ data: { fleetId: fleet.id, pickupLatitude: 0, pickupLongitude: 0 } });

    await expect(dispatchRequest({ requestId: request.id }, "dispatch-no-agent-key")).rejects.toMatchObject({ code: "NO_ELIGIBLE_AGENT" });
    await expect(dispatchRequest({ requestId: request.id }, "dispatch-no-agent-key")).rejects.toMatchObject({ code: "NO_ELIGIBLE_AGENT" });
    expect((await prisma.deliveryRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe("PENDING");
  });

  it("prevents two concurrent requests from receiving one agent", async () => {
    const fleet = await prisma.fleet.create({ data: { name: `Concurrency Fleet ${Date.now()}` } });
    fleetIds.push(fleet.id);
    await prisma.agent.create({ data: { name: "Only Agent", email: `only-${Date.now()}@example.com`, fleetId: fleet.id, status: "AVAILABLE", currentLatitude: 0, currentLongitude: 0 } });
    const requests = await prisma.deliveryRequest.createManyAndReturn({ data: [
      { fleetId: fleet.id, pickupLatitude: 0, pickupLongitude: 0 },
      { fleetId: fleet.id, pickupLatitude: 0, pickupLongitude: 0 },
    ] });

    const results = await Promise.allSettled([
      dispatchRequest({ requestId: requests[0].id }, "concurrent-request-key-a"),
      dispatchRequest({ requestId: requests[1].id }, "concurrent-request-key-b"),
    ]);
    const successes = results.filter((result) => result.status === "fulfilled");
    const failures = results.filter((result) => result.status === "rejected");

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect((failures[0] as PromiseRejectedResult).reason.code).toBe("NO_ELIGIBLE_AGENT");
    expect(await prisma.assignment.count({ where: { agent: { fleetId: fleet.id }, status: "ACTIVE" } })).toBe(1);
  });
});
