import { z } from "zod";

export const exampleValidationSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(254),
  })
  .strict();

export type ExampleValidationInput = z.infer<typeof exampleValidationSchema>;
