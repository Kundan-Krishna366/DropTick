import { errorResponse, successResponse } from "@/lib/api/responses";
import { ApplicationError } from "@/lib/api/application-error";
import { validateJsonBody } from "@/lib/api/validation";
import { dispatchSchema } from "@/modules/dispatch/dispatch.schema";
import { dispatchRequest } from "@/modules/dispatch/dispatch.service";

export async function POST(request: Request) {
  try {
    const idempotencyKey = request.headers.get("idempotency-key")?.trim();
    if (!idempotencyKey || idempotencyKey.length > 255) {
      return errorResponse(new ApplicationError("Idempotency-Key header is required", "VALIDATION_ERROR", 400));
    }
    return successResponse(await dispatchRequest(await validateJsonBody(request, dispatchSchema), idempotencyKey), "Dispatch created", 201);
  } catch (error) {
    return errorResponse(error);
  }
}
