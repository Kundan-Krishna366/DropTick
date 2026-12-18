import { getPrismaClient } from "@/lib/db/prisma";
import { ApplicationError } from "@/lib/api/application-error";
import type { Prisma } from "@/generated/prisma/client";
import { z } from "zod";

export const outcomeSchema = z.strictObject({status:z.enum(["COMPLETED","FAILED","CANCELLED"])});
export async function finishAssignment(id: string, status: z.infer<typeof outcomeSchema>["status"]) {
  return getPrismaClient().$transaction(tx => finishAssignmentInTransaction(tx, id, status));
}

export async function finishAssignmentInTransaction(tx: Prisma.TransactionClient, id: string, status: z.infer<typeof outcomeSchema>["status"]) {
  const assignment = await tx.assignment.findUnique({where:{id},include:{request:true}});
  if (!assignment) throw new ApplicationError("Assignment not found","ASSIGNMENT_NOT_FOUND",404);
  if (assignment.status === status) return assignment;
  if(status==="COMPLETED" && assignment.request.storeName && assignment.request.status!=="IN_PROGRESS")
    throw new ApplicationError("Confirm store pickup before delivery","INVALID_STATUS_TRANSITION",409);
  const [updated] = await tx.assignment.updateManyAndReturn({where:{id,status:"ACTIVE"},data:{status}});
  if (!updated) throw new ApplicationError("Assignment already ended","RESOURCE_CONFLICT",409);
  const requestStatus = status === "FAILED" ? "PENDING" : status;
  await tx.deliveryRequest.update({where:{id:assignment.requestId},data:{status:requestStatus}});
  await tx.agent.update({where:{id:assignment.agentId},data:{status:status === "FAILED" ? "OFFLINE" : "AVAILABLE"}});
  return updated;
}
