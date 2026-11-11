import { z } from "zod";
import { paginationSchema } from "@/lib/api/pagination";

export const createFleetSchema = z.object({
  name: z.string().trim().min(1).max(100),
}).strict();

export const fleetListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
});

export type CreateFleetInput = z.infer<typeof createFleetSchema>;
export type FleetListQuery = z.infer<typeof fleetListQuerySchema>;
