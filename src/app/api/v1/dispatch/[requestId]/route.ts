import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateId } from "@/lib/api/route-params";
import { getDispatch } from "@/modules/dispatch/dispatch.service";

export async function GET(_request: Request, context: { params: Promise<{ requestId: string }> }) {
  try {
    return successResponse(await getDispatch(validateId((await context.params).requestId)));
  } catch (error) {
    return errorResponse(error);
  }
}
