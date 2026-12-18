import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateJsonBody } from "@/lib/api/validation";
import { ingestLocations } from "@/modules/locations/ingest";
import { locationSchema } from "@/modules/locations/store";

export async function POST(request: Request) {
  try {
    const location = await validateJsonBody(request, locationSchema);
    const [result] = await ingestLocations([location]);
    return successResponse(result, undefined, result.accepted ? 200 : 409);
  } catch (error) {
    return errorResponse(error);
  }
}
