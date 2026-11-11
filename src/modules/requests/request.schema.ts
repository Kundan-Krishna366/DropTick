import { z } from "zod";
import { paginationSchema } from "@/lib/api/pagination";

const requestStatusSchema = z.enum(["PENDING", "ASSIGNING", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]);

export const createRequestSchema = z.object({
  fleetId: z.string().cuid(),
  pickupLatitude: z.number().min(-90).max(90).optional(),
  pickupLongitude: z.number().min(-180).max(180).optional(),
}).strict().refine((value) => (value.pickupLatitude === undefined) === (value.pickupLongitude === undefined), {
  message: "Pickup latitude and longitude must be provided together",
  path: ["pickupLatitude"],
});
export const requestStatusUpdateSchema = z.object({ status: requestStatusSchema }).strict();
export const requestListQuerySchema = paginationSchema.extend({
  fleetId: z.string().cuid().optional(),
  status: requestStatusSchema.optional(),
});

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
export type RequestStatusUpdateInput = z.infer<typeof requestStatusUpdateSchema>;
export type RequestListQuery = z.infer<typeof requestListQuerySchema>;
