import type { ChatGptHandoffInput, ChatGptHandoffState } from "@t3tools/contracts";
import { ProviderSetupError } from "@t3tools/contracts";
import * as Stream from "effect/Stream";

/** Retained for shipped clients, but never starts OAuth or transfers credentials. */
export function subscribeChatGptHandoff(
  input: ChatGptHandoffInput,
  _owner: string,
  _endpoints: { discoveryUrl: string; resource: string } | undefined = undefined,
): Stream.Stream<ChatGptHandoffState, ProviderSetupError> {
  return Stream.fail(
    new ProviderSetupError({
      instanceId: input.instanceId,
      operation: "handoff",
      detail:
        "Remote ChatGPT credential transfer is disabled in t3-fork. Use a native Codex CLI login on the destination under its applicable terms.",
    }),
  );
}
