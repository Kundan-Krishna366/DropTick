import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrismaClient } from "./prisma";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const integration = testDatabaseUrl ? describe : describe.skip;

integration("PostgreSQL integration", () => {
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
    if (fleetId) {
      await prisma.fleet.delete({ where: { id: fleetId } });
    }
    await prisma.$disconnect();
  });

  it("creates and retrieves the core entities", async () => {
    const suffix = Date.now().toString();
    const fleet = await prisma.fleet.create({ data: { name: `Integration Fleet ${suffix}` } });
    fleetId = fleet.id;

    const agent = await prisma.agent.create({
      data: {
        name: "Integration Agent",
        email: `integration-${suffix}@example.com`,
        status: "AVAILABLE",
        fleetId,
      },
    });
    agentId = agent.id;

    const request = await prisma.deliveryRequest.create({
      data: { fleetId, status: "PENDING" },
    });
    requestId = request.id;

    const assignment = await prisma.assignment.create({
      data: { agentId, requestId, status: "ACTIVE" },
    });

    const result = await prisma.fleet.findUnique({
      where: { id: fleetId },
      include: { agents: true, deliveryRequests: { include: { assignments: true } } },
    });

    expect(result?.agents[0]?.email).toContain("integration-");
    expect(result?.deliveryRequests[0]?.assignments[0]?.id).toBe(assignment.id);
  });

  it("preserves assignment history", async () => {
    await prisma.assignment.create({
      data: { agentId, requestId, status: "COMPLETED" },
    });

    await expect(
      prisma.assignment.count({ where: { requestId } }),
    ).resolves.toBe(2);
  });

  it("enforces unique email and foreign keys", async () => {
    const agent = await prisma.agent.findUniqueOrThrow({ where: { id: agentId } });

    await expect(
      prisma.agent.create({
        data: {
          name: "Duplicate Agent",
          email: agent.email,
          fleetId,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.agent.create({
        data: {
          name: "Invalid Fleet Agent",
          email: `invalid-${Date.now()}@example.com`,
          fleetId: "missing-fleet",
        },
      }),
    ).rejects.toThrow();
  });
});
