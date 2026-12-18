import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateJsonBody } from "@/lib/api/validation";
import { validateId } from "@/lib/api/route-params";
import { finishAssignment,outcomeSchema } from "@/modules/dispatch/lifecycle";

export async function PATCH(request:Request,context:{params:Promise<{id:string}>}) {
  try {
    const id = validateId((await context.params).id);
    const {status} = await validateJsonBody(request,outcomeSchema);
    return successResponse(await finishAssignment(id,status));
  } catch(error) {
    return errorResponse(error);
  }
}
