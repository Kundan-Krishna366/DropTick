import { Prisma } from "@/generated/prisma/client";
import { ApplicationError } from "@/lib/api/application-error";
import { mapDatabaseError } from "@/lib/api/database-errors";
import { paginationArgs, paginationMeta } from "@/lib/api/pagination";
import { getPrismaClient } from "@/lib/db/prisma";
import type { CreateFleetInput, FleetListQuery } from "./fleet.schema";

export async function createFleet(input: CreateFleetInput) {
  try {
    return await getPrismaClient().fleet.create({ data: input });
  } catch (error) {
    return mapDatabaseError(error, "fleet");
  }
}

export async function listFleets(query: FleetListQuery) {
  const where: Prisma.FleetWhereInput = query.search
    ? { name: { contains: query.search, mode: "insensitive" } }
    : {};
  const prisma = getPrismaClient();
  const { skip, take } = paginationArgs(query);
  const [items, total] = await prisma.$transaction([
    prisma.fleet.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
    }),
    prisma.fleet.count({ where }),
  ]);

  return { items, pagination: paginationMeta(query.page, query.limit, total) };
}

export async function getFleet(id: string) {
  const fleet = await getPrismaClient().fleet.findUnique({
    where: { id },
    include: { _count: { select: { agents: true, deliveryRequests: true } } },
  });

  if (!fleet) {
    throw new ApplicationError("Fleet not found", "FLEET_NOT_FOUND", 404);
  }

  return fleet;
}
