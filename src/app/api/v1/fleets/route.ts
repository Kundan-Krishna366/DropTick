import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateJsonBody, validateQuery } from "@/lib/api/validation";
import { createFleetSchema, fleetListQuerySchema } from "@/modules/fleets/fleet.schema";
import { createFleet, listFleets } from "@/modules/fleets/fleet.service";

export async function POST(request: Request) {
  try {
    return successResponse(await createFleet(await validateJsonBody(request, createFleetSchema)), undefined, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: Request) {
  try {
    return successResponse(await listFleets(validateQuery(new URL(request.url).searchParams, fleetListQuerySchema)));
  } catch (error) {
    return errorResponse(error);
  }
}
