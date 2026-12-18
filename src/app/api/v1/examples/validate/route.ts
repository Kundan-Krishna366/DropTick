import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateJsonBody } from "@/lib/api/validation";
import { exampleValidationSchema } from "@/lib/schemas/example";

export async function POST(request: Request) {
  try {
    const input = await validateJsonBody(request, exampleValidationSchema);

    return successResponse(input, "Request completed successfully");
  } catch (error) {
    return errorResponse(error);
  }
}
