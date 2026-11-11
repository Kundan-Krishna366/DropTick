import { z } from "zod";

export const dispatchSchema = z.object({ requestId: z.string().cuid() }).strict();

export type DispatchInput = z.infer<typeof dispatchSchema>;
