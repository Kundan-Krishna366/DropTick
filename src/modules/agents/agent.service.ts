import { Prisma } from "@/generated/prisma/client";
import { ApplicationError } from "@/lib/api/application-error";
import { mapDatabaseError } from "@/lib/api/database-errors";
import { paginationArgs, paginationMeta } from "@/lib/api/pagination";
import { getPrismaClient } from "@/lib/db/prisma";
import type { AgentStatusUpdateInput, CreateAgentInput, AgentListQuery, UpdateAgentInput } from "./agent.schema";

export async function createAgent(input: CreateAgentInput) {
  const fleet = await getPrismaClient().fleet.findUnique({ where: { id: input.fleetId }, select: { id: true } });
  if (!fleet) throw new ApplicationError("Fleet not found", "FLEET_NOT_FOUND", 404);

  try {
    return await getPrismaClient().agent.create({ data: { ...input, status: "AVAILABLE" } });
  } catch (error) {
    return mapDatabaseError(error, "agent", "DUPLICATE_AGENT_EMAIL");
  }
}

export async function listAgents(query: AgentListQuery) {
  const where: Prisma.AgentWhereInput = {
    ...(query.fleetId ? { fleetId: query.fleetId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search ? { OR: [{ name: { contains: query.search, mode: "insensitive" } }, { email: { contains: query.search, mode: "insensitive" } }] } : {}),
  };
  const prisma = getPrismaClient();
  const { skip, take } = paginationArgs(query);
  const [items, total] = await prisma.$transaction([
    prisma.agent.findMany({ where, select: { id: true, name: true, email: true, status: true, fleetId: true, createdAt: true, updatedAt: true }, orderBy: { createdAt: "desc" }, skip, take }),
    prisma.agent.count({ where }),
  ]);
  return { items, pagination: paginationMeta(query.page, query.limit, total) };
}

export async function getAgent(id: string) {
  const agent = await getPrismaClient().agent.findUnique({ where: { id }, include: { fleet: { select: { id: true, name: true } } } });
  if (!agent) throw new ApplicationError("Agent not found", "AGENT_NOT_FOUND", 404);
  return agent;
}

export async function updateAgent(id: string, input: UpdateAgentInput) {
  await getAgent(id);
  try {
    return await getPrismaClient().agent.update({ where: { id }, data: input });
  } catch (error) {
    return mapDatabaseError(error, "agent", "DUPLICATE_AGENT_EMAIL");
  }
}

const allowedStatusTransitions: Record<string, string[]> = {
  AVAILABLE: ["AVAILABLE", "BUSY", "OFFLINE"],
  BUSY: ["BUSY", "AVAILABLE", "OFFLINE"],
  OFFLINE: ["OFFLINE", "AVAILABLE"],
};

export async function updateAgentStatus(id: string, input: AgentStatusUpdateInput) {
  const agent = await getAgent(id);
  if (!allowedStatusTransitions[agent.status]?.includes(input.status)) {
    throw new ApplicationError("Agent status transition is not allowed", "INVALID_STATUS_TRANSITION", 409);
  }

  const updated = await getPrismaClient().agent.updateMany({ where: { id, status: agent.status,
    ...(input.status !== "BUSY" && {assignments:{none:{status:"ACTIVE"}}}) }, data: { status: input.status } });
  if (updated.count !== 1) throw new ApplicationError("Agent status changed concurrently", "RESOURCE_CONFLICT", 409);
  return getAgent(id);
}
