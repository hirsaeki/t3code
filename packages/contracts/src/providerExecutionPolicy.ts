import type { ServerProvider, ServerProviderModel } from "./server.ts";

export type ProviderExecutionOrigin =
  | "interactive"
  | "delegation"
  | "background"
  | "helper"
  | "history-replay";

/** Application policy, not contractual permission. Call with destination runtime auth. */
export function providerExecutionDenial(input: {
  readonly provider: Pick<ServerProvider, "driver" | "auth">;
  readonly origin: ProviderExecutionOrigin;
  readonly relaxed?: boolean;
  readonly helperConsent?: boolean;
  readonly model?: Pick<ServerProviderModel, "executionAuth"> | undefined;
}): string | undefined {
  const { provider, origin } = input;
  const auth: ServerProvider["auth"] =
    provider.driver === "opencode"
      ? (input.model?.executionAuth ?? { status: "unknown" })
      : provider.auth;
  const method = (auth.type ?? "").toLowerCase();
  const interactive = origin === "interactive";
  const api = [
    "api_key",
    "api-key",
    "apikey",
    "api_key_helper",
    "bedrock",
    "amazonbedrock",
    "vertex",
    "foundry",
    "local",
  ].includes(method);

  if (provider.driver === "opencode" && !interactive) {
    if (auth.status === "authenticated" && ["api_key", "local"].includes(method)) {
      return undefined;
    }
    return "OpenCode automation requires verified API or local authentication for the selected model. OAuth/subscription routes and an unverified wrapper account cannot be enabled by the automation toggle. Select an independently billed API or local model and refresh its authentication.";
  }

  if (provider.driver === "claudeAgent") {
    if (
      [
        "claude.ai",
        "oauth",
        "oauth_token",
        "subscription",
        "pro",
        "max",
        "team",
        "enterprise",
      ].includes(method)
    ) {
      return "The embedded Claude Agent SDK requires supported API or cloud authentication. Claude.ai subscription routing is not enabled by the automation toggle. Configure API/cloud billing explicitly, or use the native Claude Code terminal.";
    }
    // Native status and SDK account information remain authoritative at the adapter.
    return auth.status === "authenticated" &&
      (api || method === "customendpoint" || method === "third_party")
      ? undefined
      : "The embedded Claude Agent SDK requires verified API or cloud authentication. Refresh the selected provider's authentication before retrying; an unknown route cannot be relaxed.";
  }

  if (provider.driver === "antigravity" && !interactive) {
    if (
      auth.status !== "authenticated" ||
      !["gemini-api-key", "agent-platform", "oauth-business", "oauth-personal"].includes(method)
    ) {
      return "Antigravity automation requires a verified effective authentication method. Cached or terminal login and the presence of an API key do not establish the selected authentication path. Sign in or explicitly configure supported API/cloud authentication.";
    }
    if (method === "oauth-personal") {
      // Updated Antigravity terms permit orchestration of the unmodified native harness.
      return origin === "delegation" || origin === "background"
        ? undefined
        : "Antigravity consumer OAuth supports native agent orchestration, but T3 still restricts text helpers and injected history. Select a supported API/cloud authentication path for those uses.";
    }
    if (method === "oauth-business" && input.relaxed !== true) {
      return "Antigravity business OAuth automation is restricted conservatively because applicable enterprise permissions vary. Verify your agreement before explicitly relaxing this provider's precautionary restriction, or select API/cloud authentication.";
    }
    return undefined;
  }

  if (auth.subscriptionSharing === true) {
    if (interactive) return undefined;
    if (
      origin === "helper" &&
      input.helperConsent === true &&
      auth.status === "authenticated" &&
      auth.executionIdentity
    ) {
      return undefined;
    }
    return "Managed Sign in with ChatGPT permits owner interaction and explicitly enabled AI text helpers. This execution path has no applicable owner/account-bound background consent, or would expose plan usage to another tool. Use native Codex under its applicable terms or explicitly select independent API billing. Relaxing automation restrictions is not consent.";
  }

  if (interactive) return undefined;
  if (auth.status !== "authenticated" || method === "" || method === "unknown" || method === "pi") {
    return "Automation is unavailable until the destination's effective authentication is known. Authenticate the selected provider explicitly; relaxing precautionary restrictions does not identify its billing path.";
  }
  const native =
    (provider.driver === "codex" && method === "chatgpt") ||
    (provider.driver === "cursor" && method === "browser") ||
    (provider.driver === "grok" && method === "cached_token") ||
    (provider.driver === "kiro" &&
      ["builderid", "iamidentitycenter", "socialgithub", "socialgoogle"].includes(method));
  if (api || native) return undefined;
  if (input.relaxed === true) return undefined;
  return "This provider's automation permissions are not established for the current authentication path. Review the provider and downstream account terms before explicitly relaxing this provider's precautionary restriction, or select a verified API/local path.";
}
