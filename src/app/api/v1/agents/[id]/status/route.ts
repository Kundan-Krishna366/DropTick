import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateId } from "@/lib/api/route-params";
import { validateJsonBody } from "@/lib/api/validation";
import { agentStatusUpdateSchema } from "@/modules/agents/agent.schema";
import { updateAgentStatus } from "@/modules/agents/agent.service";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = validateId((await context.params).id);
    return successResponse(await updateAgentStatus(id, await validateJsonBody(request, agentStatusUpdateSchema)));
  } catch (error) {
    return errorResponse(error);
  }
}
