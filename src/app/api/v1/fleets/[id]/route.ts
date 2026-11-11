import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateId } from "@/lib/api/route-params";
import { getFleet } from "@/modules/fleets/fleet.service";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    return successResponse(await getFleet(validateId((await context.params).id)));
  } catch (error) {
    return errorResponse(error);
  }
}
