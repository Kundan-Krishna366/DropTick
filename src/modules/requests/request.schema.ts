import { z } from "zod";
import { paginationSchema } from "@/lib/api/pagination";

const requestStatusSchema = z.enum(["PACKING","PENDING", "ASSIGNING", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]);

export const createRequestSchema = z.object({
  deliveryAddress:z.string().trim().min(1).max(240).optional(),
  customerLatitude:z.number().min(-90).max(90).optional(),
  customerLongitude:z.number().min(-180).max(180).optional(),
  priority: z.number().int().min(0).max(9).optional(),
  fleetId: z.string().cuid(),
  pickupLatitude: z.number().min(-90).max(90).optional(),
  pickupLongitude: z.number().min(-180).max(180).optional(),
}).strict().refine(v=>(v.customerLatitude===undefined)===(v.customerLongitude===undefined) && !(v.customerLatitude!==undefined && v.pickupLatitude!==undefined), "Supply either a customer location or a pickup location").refine((value) => (value.pickupLatitude === undefined) === (value.pickupLongitude === undefined), {
  message: "Pickup latitude and longitude must be provided together",
  path: ["pickupLatitude"],
});
export const requestStatusUpdateSchema = z.object({ status: requestStatusSchema, assignmentId: z.string().cuid().optional() }).strict();
export const requestListQuerySchema = paginationSchema.extend({
  fleetId: z.string().cuid().optional(),
  status: requestStatusSchema.optional(),
});

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
export type RequestStatusUpdateInput = z.infer<typeof requestStatusUpdateSchema>;
export type RequestListQuery = z.infer<typeof requestListQuerySchema>;
