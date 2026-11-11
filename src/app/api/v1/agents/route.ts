import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateJsonBody, validateQuery } from "@/lib/api/validation";
import { createAgentSchema, agentListQuerySchema } from "@/modules/agents/agent.schema";
import { createAgent, listAgents } from "@/modules/agents/agent.service";

export async function POST(request: Request) {
  try {
    return successResponse(await createAgent(await validateJsonBody(request, createAgentSchema)), undefined, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: Request) {
  try {
    return successResponse(await listAgents(validateQuery(new URL(request.url).searchParams, agentListQuerySchema)));
  } catch (error) {
    return errorResponse(error);
  }
}
