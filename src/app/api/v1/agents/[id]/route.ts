import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateId } from "@/lib/api/route-params";
import { validateJsonBody } from "@/lib/api/validation";
import { updateAgentSchema } from "@/modules/agents/agent.schema";
import { getAgent, updateAgent } from "@/modules/agents/agent.service";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    return successResponse(await getAgent(validateId((await context.params).id)));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = validateId((await context.params).id);
    return successResponse(await updateAgent(id, await validateJsonBody(request, updateAgentSchema)));
  } catch (error) {
    return errorResponse(error);
  }
}
