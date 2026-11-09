import { z, type ZodType } from "zod";
import { ApplicationError, type ErrorDetail } from "./application-error";

function validationError(error: z.ZodError) {
  const details: ErrorDetail[] = error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
    code: issue.code,
  }));

  return new ApplicationError(
    "Request validation failed",
    "VALIDATION_ERROR",
    400,
    details,
  );
}

export function validate<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw validationError(result.error);
  }

  return result.data;
}

export async function validateJsonBody<T>(
  request: Request,
  schema: ZodType<T>,
): Promise<T> {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    throw new ApplicationError(
      "Request body must be valid JSON",
      "INVALID_JSON",
      400,
    );
  }

  return validate(schema, body);
}

export function validateQuery<T>(
  searchParams: URLSearchParams,
  schema: ZodType<T>,
): T {
  return validate(schema, Object.fromEntries(searchParams.entries()));
}
