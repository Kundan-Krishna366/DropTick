import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateId } from "@/lib/api/route-params";
import { validateJsonBody } from "@/lib/api/validation";
import { requestStatusUpdateSchema } from "@/modules/requests/request.schema";
import { updateRequestStatus } from "@/modules/requests/request.service";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = validateId((await context.params).id);
    return successResponse(await updateRequestStatus(id, await validateJsonBody(request, requestStatusUpdateSchema)));
  } catch (error) {
    return errorResponse(error);
  }
}
