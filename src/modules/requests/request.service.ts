import { storeOrder } from "./store-order";
import { Prisma } from "@/generated/prisma/client";
import { ApplicationError } from "@/lib/api/application-error";
import { mapDatabaseError } from "@/lib/api/database-errors";
import { paginationArgs, paginationMeta } from "@/lib/api/pagination";
import { getPrismaClient } from "@/lib/db/prisma";
import type { CreateRequestInput, RequestListQuery, RequestStatusUpdateInput } from "./request.schema";

export async function createRequest(input: CreateRequestInput) {
  const fleet = await getPrismaClient().fleet.findUnique({ where: { id: input.fleetId }, select: { id: true } });
  if (!fleet) throw new ApplicationError("Fleet not found", "FLEET_NOT_FOUND", 404);
  try {
    return await getPrismaClient().deliveryRequest.create({ data: { ...input, ...(input.customerLatitude!=null && input.customerLongitude!=null ? storeOrder(input.customerLatitude,input.customerLongitude) : {status:"PENDING" as const}) } });
  } catch (error) {
    return mapDatabaseError(error, "fleet");
  }
}

export async function listRequests(query: RequestListQuery) {
  const where: Prisma.DeliveryRequestWhereInput = {
    ...(query.fleetId ? { fleetId: query.fleetId } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const prisma = getPrismaClient();
  const { skip, take } = paginationArgs(query);
  const [items, total] = await prisma.$transaction([
    prisma.deliveryRequest.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    prisma.deliveryRequest.count({ where }),
  ]);
  return { items, pagination: paginationMeta(query.page, query.limit, total) };
}

export async function getRequest(id: string) {
  const request = await getPrismaClient().deliveryRequest.findUnique({
    where: { id },
    include: {
      fleet: { select: { id: true, name: true } },
      assignments: { orderBy: { createdAt: "desc" }, include: { agent: { select: { id: true, name: true, email: true } } } },
    },
  });
  if (!request) throw new ApplicationError("Delivery request not found", "REQUEST_NOT_FOUND", 404);
  return request;
}

const allowedStatusTransitions: Record<string, string[]> = {
  PACKING: ["PENDING","CANCELLED"],
  PENDING: ["PENDING", "ASSIGNING", "CANCELLED"],
  ASSIGNING: ["ASSIGNING", "PENDING", "ASSIGNED", "CANCELLED"],
  ASSIGNED: ["ASSIGNED", "IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["IN_PROGRESS", "COMPLETED"],
  COMPLETED: ["COMPLETED"],
  CANCELLED: ["CANCELLED"],
};

export async function updateRequestStatus(id: string, input: RequestStatusUpdateInput) {
  const request = await getRequest(id);
  if (!allowedStatusTransitions[request.status]?.includes(input.status)) {
    throw new ApplicationError("Delivery request status transition is not allowed", "INVALID_STATUS_TRANSITION", 409);
  }

  const assignmentId = input.assignmentId ?? request.assignments.find(row => row.status === "ACTIVE")?.id;
  const updated = await getPrismaClient().deliveryRequest.updateMany({ where: { id, status: request.status,
    ...(input.status === "IN_PROGRESS" && assignmentId && {updatedAt:request.updatedAt,assignments:{some:{id:assignmentId,status:"ACTIVE"}}}),
    ...(["COMPLETED","CANCELLED"].includes(input.status) && {assignments:{none:{status:"ACTIVE"}}}) }, data: { status: input.status } });
  if (updated.count !== 1) throw new ApplicationError("Delivery request status changed concurrently", "RESOURCE_CONFLICT", 409);
  return getRequest(id);
}
