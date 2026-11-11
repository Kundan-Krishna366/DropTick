import { z } from "zod";
import { validate } from "./validation";

const routeParamsSchema = z.object({ id: z.string().cuid() });

export function validateId(value: string) {
  return validate(routeParamsSchema, { id: value }).id;
}
