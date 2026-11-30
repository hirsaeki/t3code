import type {
  OrchestrationV2AppThread,
  OrchestrationV2ConversationMessage,
  ProviderExecutionOrigin,
} from "@t3tools/contracts";

export function executionOriginForMessage(
  thread: Pick<
    OrchestrationV2AppThread,
    "linkOrigin" | "delegatedFrom" | "workflowRun" | "lineage" | "creationSource"
  >,
  message: Pick<
    OrchestrationV2ConversationMessage,
    "createdBy" | "creationSource" | "scheduledTaskId" | "senderThreadId" | "linkedSender"
  >,
): ProviderExecutionOrigin {
  if (
    thread.linkOrigin !== undefined ||
    thread.delegatedFrom != null ||
    thread.creationSource === "mcp" ||
    (thread.lineage.relationshipToParent === "subagent" && thread.creationSource !== "provider") ||
    message.creationSource === "mcp" ||
    message.senderThreadId !== undefined ||
    message.linkedSender !== undefined ||
    (message.createdBy === "agent" && message.creationSource !== "provider")
  )
    return "delegation";
  if (thread.workflowRun !== undefined || message.scheduledTaskId !== undefined)
    return "background";
  if (message.creationSource === "provider") return "interactive";
  return message.createdBy === "user" && ["web", "mobile"].includes(message.creationSource)
    ? "interactive"
    : "background";
}
