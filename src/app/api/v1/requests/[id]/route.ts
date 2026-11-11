import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateId } from "@/lib/api/route-params";
import { getRequest } from "@/modules/requests/request.service";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    return successResponse(await getRequest(validateId((await context.params).id)));
  } catch (error) {
    return errorResponse(error);
  }
}
