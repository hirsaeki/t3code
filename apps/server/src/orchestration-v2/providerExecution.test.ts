import { EnvironmentId, ScheduledTaskId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { executionOriginForMessage } from "./providerExecution.ts";

type Thread = Parameters<typeof executionOriginForMessage>[0];
type Message = Parameters<typeof executionOriginForMessage>[1];

const threadId = ThreadId.make("owner-thread");
const parentThreadId = ThreadId.make("parent-thread");
const environmentId = EnvironmentId.make("linked-environment");
const directThread: Thread = {
  creationSource: "web",
  lineage: { rootThreadId: threadId, parentThreadId: null, relationshipToParent: null },
};
const directMessage: Message = { createdBy: "user", creationSource: "web" };
const subagentLineage: Thread["lineage"] = {
  rootThreadId: parentThreadId,
  parentThreadId,
  relationshipToParent: "subagent",
};

interface OriginCase {
  readonly name: string;
  readonly thread?: Partial<Thread>;
  readonly message?: Partial<Message>;
  readonly expected: ReturnType<typeof executionOriginForMessage>;
}

const cases: ReadonlyArray<OriginCase> = [
  { name: "direct web owner prompt", expected: "interactive" },
  {
    name: "direct mobile owner prompt",
    message: { creationSource: "mobile" },
    expected: "interactive",
  },
  {
    name: "human approval does not relabel a remotely delegated thread",
    thread: { delegatedFrom: { environmentId, threadId: parentThreadId, title: "Parent" } },
    expected: "delegation",
  },
  {
    name: "human approval does not relabel a linked environment thread",
    thread: { linkOrigin: { sessionId: "linked-session", label: "External agent" } },
    expected: "delegation",
  },
  {
    name: "full link access remains external delegation",
    thread: {
      linkOrigin: { sessionId: "linked-session", label: "External agent", access: "full-access" },
    },
    expected: "delegation",
  },
  {
    name: "human approval does not relabel an app-created subagent",
    thread: { lineage: subagentLineage },
    expected: "delegation",
  },
  {
    name: "MCP input on an existing owner thread",
    message: { creationSource: "mcp" },
    expected: "delegation",
  },
  {
    name: "human approval on a local MCP-created thread keeps delegated provenance",
    thread: { creationSource: "mcp" },
    expected: "delegation",
  },
  {
    name: "same-environment sender provenance survives user attribution",
    message: { senderThreadId: parentThreadId },
    expected: "delegation",
  },
  {
    name: "linked sender provenance survives user attribution",
    message: {
      linkedSender: { environmentId, threadId: parentThreadId, title: "External parent" },
    },
    expected: "delegation",
  },
  {
    name: "application agent on an existing owner thread",
    message: { createdBy: "agent", creationSource: "server" },
    expected: "delegation",
  },
  {
    name: "scheduled owner message remains background work",
    message: { scheduledTaskId: ScheduledTaskId.make("scheduled-task") },
    expected: "background",
  },
  {
    name: "workflow on an existing owner thread remains background work",
    message: { createdBy: "system", creationSource: "server" },
    expected: "background",
  },
  {
    name: "owner message on a workflow thread remains background work",
    thread: {
      workflowRun: {
        environmentId,
        runId: "workflow-run",
        workflow: "Daily review",
        step: "review",
      },
    },
    expected: "background",
  },
  {
    name: "system continuation loop",
    message: { createdBy: "system", creationSource: "server" },
    expected: "background",
  },
  {
    name: "server attribution alone does not establish owner interaction",
    message: { creationSource: "server" },
    expected: "background",
  },
  {
    name: "provider-native continuation keeps native interaction",
    message: { createdBy: "agent", creationSource: "provider" },
    expected: "interactive",
  },
  {
    name: "provider-native subagent keeps native interaction",
    thread: { creationSource: "provider", lineage: subagentLineage },
    message: { createdBy: "agent", creationSource: "provider" },
    expected: "interactive",
  },
  {
    name: "native continuation does not erase linked thread provenance",
    thread: { linkOrigin: { sessionId: "linked-session", label: "External agent" } },
    message: { createdBy: "agent", creationSource: "provider" },
    expected: "delegation",
  },
  {
    name: "native attribution does not erase a schedule",
    message: {
      createdBy: "agent",
      creationSource: "provider",
      scheduledTaskId: ScheduledTaskId.make("scheduled-task"),
    },
    expected: "background",
  },
];

describe("executionOriginForMessage", () => {
  it.each(cases)("$name", ({ thread, message, expected }) => {
    expect(
      executionOriginForMessage(
        { ...directThread, ...thread },
        { ...directMessage, ...message },
      ),
    ).toBe(expected);
  });
});
