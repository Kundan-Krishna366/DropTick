import { z } from "zod";
import { paginationSchema } from "@/lib/api/pagination";

const requestStatusSchema = z.enum(["PENDING", "ASSIGNING", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]);

export const createRequestSchema = z.object({ fleetId: z.string().cuid() }).strict();
export const requestStatusUpdateSchema = z.object({ status: requestStatusSchema }).strict();
export const requestListQuerySchema = paginationSchema.extend({
  fleetId: z.string().cuid().optional(),
  status: requestStatusSchema.optional(),
});

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
export type RequestStatusUpdateInput = z.infer<typeof requestStatusUpdateSchema>;
export type RequestListQuery = z.infer<typeof requestListQuerySchema>;
