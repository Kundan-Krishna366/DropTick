import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ApplicationError } from "@/lib/api/application-error";
import { getPrismaClient } from "@/lib/db/prisma";
import { createFleet, getFleet, listFleets } from "@/modules/fleets/fleet.service";
import { createAgent, listAgents, updateAgent, updateAgentStatus } from "@/modules/agents/agent.service";
import { createRequest, getRequest, listRequests, updateRequestStatus } from "@/modules/requests/request.service";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const integration = testDatabaseUrl ? describe : describe.skip;

integration("Phase 3 management modules", () => {
  let prisma: ReturnType<typeof getPrismaClient>;
  let fleetId: string;
  let agentId: string;
  let requestId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    prisma = getPrismaClient();
    await prisma.$connect();
  });

  afterAll(async () => {
    if (fleetId) await prisma.fleet.delete({ where: { id: fleetId } });
    await prisma.$disconnect();
  });

  it("creates, retrieves, searches, and paginates fleets", async () => {
    const suffix = Date.now().toString();
    const fleet = await createFleet({ name: `Phase 3 Fleet ${suffix}` });
    fleetId = fleet.id;

    const list = await listFleets({ page: 1, limit: 1, search: `Phase 3 Fleet ${suffix}` });
    const details = await getFleet(fleetId);

    expect(list.items).toHaveLength(1);
    expect(list.pagination.total).toBe(1);
    expect(details._count).toEqual({ agents: 0, deliveryRequests: 0 });
  });

  it("manages agents and enforces profile and status rules", async () => {
    const suffix = Date.now().toString();
    const agent = await createAgent({ name: "Phase 3 Agent", email: `phase3-${suffix}@example.com`, fleetId });
    agentId = agent.id;

    await expect(createAgent({ name: "Missing Fleet", email: `missing-${suffix}@example.com`, fleetId: "ckxxxxxxxxxxxxxxxxxxxxxxxxx" })).rejects.toMatchObject({ code: "FLEET_NOT_FOUND" });
    await expect(createAgent({ name: "Duplicate", email: agent.email, fleetId })).rejects.toMatchObject({ code: "DUPLICATE_AGENT_EMAIL" });

    const updated = await updateAgent(agentId, { name: "Updated Agent" });
    expect(updated.name).toBe("Updated Agent");
    expect((await listAgents({ page: 1, limit: 20, fleetId, status: "AVAILABLE", search: "Updated" })).items).toHaveLength(1);

    const busy = await updateAgentStatus(agentId, { status: "BUSY" });
    expect(busy.status).toBe("BUSY");
    await expect(updateAgentStatus(agentId, { status: "AVAILABLE" })).resolves.toMatchObject({ status: "AVAILABLE" });
  });

  it("creates requests and enforces request transition rules", async () => {
    const request = await createRequest({ fleetId });
    requestId = request.id;

    expect((await getRequest(requestId)).status).toBe("PENDING");
    expect((await listRequests({ page: 1, limit: 20, fleetId, status: "PENDING" })).items).toHaveLength(1);
    await expect(updateRequestStatus(requestId, { status: "IN_PROGRESS" })).rejects.toMatchObject({ code: "INVALID_STATUS_TRANSITION" });
    await updateRequestStatus(requestId, { status: "ASSIGNING" });
    await updateRequestStatus(requestId, { status: "ASSIGNED" });
    await updateRequestStatus(requestId, { status: "IN_PROGRESS" });
    await updateRequestStatus(requestId, { status: "COMPLETED" });
    await expect(updateRequestStatus(requestId, { status: "CANCELLED" })).rejects.toMatchObject({ code: "INVALID_STATUS_TRANSITION" });
  });

  it("returns not-found application errors", async () => {
    await expect(getFleet("ckxxxxxxxxxxxxxxxxxxxxxxxxx")).rejects.toMatchObject({ code: "FLEET_NOT_FOUND" });
    await expect(getRequest("ckxxxxxxxxxxxxxxxxxxxxxxxxx")).rejects.toMatchObject({ code: "REQUEST_NOT_FOUND" });
    await expect(updateAgentStatus("ckxxxxxxxxxxxxxxxxxxxxxxxxx", { status: "AVAILABLE" })).rejects.toBeInstanceOf(ApplicationError);
  });
});
