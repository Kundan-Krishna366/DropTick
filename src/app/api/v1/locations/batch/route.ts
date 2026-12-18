import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateJsonBody } from "@/lib/api/validation";
import { batchSchema, ingestLocations } from "@/modules/locations/ingest";

export async function POST(request: Request) {
  try {
    const { updates } = await validateJsonBody(request, batchSchema);
    return successResponse(await ingestLocations(updates));
  } catch (error) {
    return errorResponse(error);
  }
}
