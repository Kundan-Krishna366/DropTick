import { z } from "zod";
import { paginationSchema } from "@/lib/api/pagination";

const agentStatusSchema = z.enum(["AVAILABLE", "BUSY", "OFFLINE"]);
const latitudeSchema = z.number().min(-90).max(90);
const longitudeSchema = z.number().min(-180).max(180);

export const createAgentSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  fleetId: z.string().cuid(),
  currentLatitude: latitudeSchema.optional(),
  currentLongitude: longitudeSchema.optional(),
}).strict().refine((value) => (value.currentLatitude === undefined) === (value.currentLongitude === undefined), {
  message: "Current latitude and longitude must be provided together",
  path: ["currentLatitude"],
});

export const updateAgentSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  email: z.string().trim().email().max(254).optional(),
  currentLatitude: latitudeSchema.optional(),
  currentLongitude: longitudeSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "At least one profile field is required",
}).refine((value) => value.currentLatitude === undefined || value.currentLongitude !== undefined, {
  message: "Current latitude and longitude must be provided together",
  path: ["currentLongitude"],
}).refine((value) => value.currentLongitude === undefined || value.currentLatitude !== undefined, {
  message: "Current latitude and longitude must be provided together",
  path: ["currentLatitude"],
});

export const agentStatusUpdateSchema = z.object({
  status: agentStatusSchema,
}).strict();

export const agentListQuerySchema = paginationSchema.extend({
  fleetId: z.string().cuid().optional(),
  status: agentStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
});

export type CreateAgentInput = z.infer<typeof createAgentSchema>;
export type UpdateAgentInput = z.infer<typeof updateAgentSchema>;
export type AgentStatusUpdateInput = z.infer<typeof agentStatusUpdateSchema>;
export type AgentListQuery = z.infer<typeof agentListQuerySchema>;
