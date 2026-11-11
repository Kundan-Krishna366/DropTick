import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateJsonBody, validateQuery } from "@/lib/api/validation";
import { createRequestSchema, requestListQuerySchema } from "@/modules/requests/request.schema";
import { createRequest, listRequests } from "@/modules/requests/request.service";

export async function POST(request: Request) {
  try {
    return successResponse(await createRequest(await validateJsonBody(request, createRequestSchema)), undefined, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: Request) {
  try {
    return successResponse(await listRequests(validateQuery(new URL(request.url).searchParams, requestListQuerySchema)));
  } catch (error) {
    return errorResponse(error);
  }
}
