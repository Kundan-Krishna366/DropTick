import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateJsonBody } from "@/lib/api/validation";
import { exampleValidationSchema } from "@/lib/schemas/example";
import { processExampleValidation } from "@/lib/services/example-service";

export async function POST(request: Request) {
  try {
    const input = await validateJsonBody(request, exampleValidationSchema);
    const result = processExampleValidation(input);

    return successResponse(result, "Request completed successfully");
  } catch (error) {
    return errorResponse(error);
  }
}
