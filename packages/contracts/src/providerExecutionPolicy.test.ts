import { describe, expect, it } from "vite-plus/test";

import { ProviderDriverKind } from "./providerInstance.ts";
import {
  providerExecutionDenial,
  type ProviderExecutionOrigin,
} from "./providerExecutionPolicy.ts";
import type { ServerProvider, ServerProviderAuth, ServerProviderModel } from "./server.ts";

const provider = (
  driver: string,
  type: string | undefined,
  auth: Partial<ServerProviderAuth> = {},
): Pick<ServerProvider, "driver" | "auth"> => ({
  driver: ProviderDriverKind.make(driver),
  auth: { status: "authenticated", ...(type === undefined ? {} : { type }), ...auth },
});

interface PolicyCase {
  readonly name: string;
  readonly provider: Pick<ServerProvider, "driver" | "auth">;
  readonly origin: ProviderExecutionOrigin;
  readonly helperConsent?: boolean;
  readonly model?: Pick<ServerProviderModel, "executionAuth">;
  readonly allowed: boolean | "relaxed";
}

const managed = (auth: Partial<ServerProviderAuth> = {}) =>
  provider("codex", "chatgpt", {
    subscriptionSharing: true,
    executionIdentity: "opaque-sign-in-revision",
    ...auth,
  });

const cases: ReadonlyArray<PolicyCase> = [
  {
    name: "direct Antigravity consumer interaction",
    provider: provider("antigravity", "oauth-personal"),
    origin: "interactive",
    allowed: true,
  },
  ...(["delegation", "background"] as const).flatMap((origin) => [
    {
      name: `verified Antigravity consumer ${origin} is supported by default`,
      provider: provider("antigravity", "oauth-personal"),
      origin,
      allowed: true,
    },
    {
      name: `unverified Antigravity consumer ${origin} stays blocked`,
      provider: provider("antigravity", "oauth-personal", { status: "unknown" }),
      origin,
      allowed: false,
    },
  ]),
  ...(["helper", "history-replay"] as const).map((origin) => ({
    name: `Antigravity consumer ${origin} remains restricted in T3`,
    provider: provider("antigravity", "oauth-personal"),
    origin,
    helperConsent: true,
    allowed: false,
  })),
  ...([undefined, "unknown", "terminal-login"] as const).map((type) => ({
    name: `Antigravity ${type ?? "missing"} auth cannot establish an effective route`,
    provider: provider("antigravity", type),
    origin: "delegation" as const,
    allowed: false,
  })),
  {
    name: "Antigravity API selection before successful authentication",
    provider: provider("antigravity", "gemini-api-key", { status: "unknown" }),
    origin: "background",
    allowed: false,
  },
  ...(["gemini-api-key", "agent-platform"] as const).map((type) => ({
    name: `explicit Antigravity ${type} authentication`,
    provider: provider("antigravity", type),
    origin: "delegation" as const,
    allowed: true,
  })),
  {
    name: "Antigravity business precaution requires its explicit override",
    provider: provider("antigravity", "oauth-business"),
    origin: "background",
    allowed: "relaxed",
  },
  ...(
    [
      "claude.ai",
      "oauth",
      "oauth_token",
      "subscription",
      "pro",
      "max",
      "team",
      "enterprise",
    ] as const
  ).map((type) => ({
    name: `embedded Claude ${type} restriction also applies to direct prompts`,
    provider: provider("claudeAgent", type),
    origin: "interactive" as const,
    allowed: false,
  })),
  ...([undefined, "unknown"] as const).map((type) => ({
    name: `embedded Claude ${type ?? "missing"} billing cannot be relaxed`,
    provider: provider("claudeAgent", type),
    origin: "interactive" as const,
    allowed: false,
  })),
  ...(["api_key", "api_key_helper", "bedrock", "vertex", "foundry"] as const).map((type) => ({
    name: `verified embedded Claude ${type} billing`,
    provider: provider("claudeAgent", type),
    origin: "delegation" as const,
    allowed: true,
  })),
  {
    name: "managed ChatGPT owner interaction",
    provider: managed(),
    origin: "interactive",
    allowed: true,
  },
  {
    name: "managed ChatGPT helper requires consent",
    provider: managed(),
    origin: "helper",
    helperConsent: false,
    allowed: false,
  },
  {
    name: "managed ChatGPT helper with owner consent and current identity",
    provider: managed(),
    origin: "helper",
    helperConsent: true,
    allowed: true,
  },
  {
    name: "managed ChatGPT helper cannot reuse consent without a sign-in identity",
    provider: provider("codex", "chatgpt", { subscriptionSharing: true }),
    origin: "helper",
    helperConsent: true,
    allowed: false,
  },
  {
    name: "managed ChatGPT helper cannot reuse consent after sign-out",
    provider: managed({ status: "unauthenticated" }),
    origin: "helper",
    helperConsent: true,
    allowed: false,
  },
  ...(["delegation", "background", "history-replay"] as const).map((origin) => ({
    name: `managed ChatGPT helper consent does not authorize ${origin}`,
    provider: managed(),
    origin,
    helperConsent: true,
    allowed: false,
  })),
  {
    name: "native Codex ChatGPT is distinct from managed token sharing",
    provider: provider("codex", "chatgpt"),
    origin: "helper",
    helperConsent: false,
    allowed: true,
  },
  ...(["apiKey", "amazonBedrock"] as const).map((type) => ({
    name: `native Codex ${type} billing`,
    provider: provider("codex", type),
    origin: "background" as const,
    allowed: true,
  })),
  {
    name: "native Cursor browser account",
    provider: provider("cursor", "browser"),
    origin: "delegation",
    allowed: true,
  },
  {
    name: "native Grok cached account",
    provider: provider("grok", "cached_token"),
    origin: "background",
    allowed: true,
  },
  {
    name: "Kiro effective API account from whoami",
    provider: provider("kiro", "api_key"),
    origin: "delegation",
    allowed: true,
  },
  {
    name: "Kiro without an effective account cannot infer billing from an environment key",
    provider: provider("kiro", undefined),
    origin: "background",
    allowed: false,
  },
  ...(["api_key", "api-key", "local"] as const).map((type) => ({
    name: `independently verified ${type} path`,
    provider: provider("custom", type),
    origin: "background" as const,
    allowed: true,
  })),
  {
    name: "known third-party subscription has only a precautionary restriction",
    provider: provider("custom", "subscription"),
    origin: "background",
    allowed: "relaxed",
  },
  ...([undefined, "unknown"] as const).map((type) => ({
    name: `unknown destination ${type ?? "missing"} authentication has no fallback`,
    provider: provider("custom", type),
    origin: "background" as const,
    allowed: false,
  })),
  {
    name: "signed-out API destination does not switch to another account",
    provider: provider("custom", "api_key", { status: "unauthenticated" }),
    origin: "delegation",
    allowed: false,
  },
  {
    name: "selected model API billing resolves an aggregate unknown account",
    provider: provider("opencode", undefined, { status: "unknown" }),
    model: { executionAuth: { status: "authenticated", type: "api_key" } },
    origin: "background",
    allowed: true,
  },
  {
    name: "selected model unknown billing does not inherit another model's API account",
    provider: provider("opencode", "api_key"),
    model: { executionAuth: { status: "unknown" } },
    origin: "background",
    allowed: false,
  },
  {
    name: "selected model signed-out billing does not inherit another model's API account",
    provider: provider("opencode", "api_key"),
    model: { executionAuth: { status: "unauthenticated", type: "api_key" } },
    origin: "delegation",
    allowed: false,
  },
  {
    name: "OpenCode v1 or custom wrapper API label does not prove the selected model's billing",
    provider: provider("opencode", "api_key"),
    origin: "background",
    allowed: false,
  },
  {
    name: "OpenCode downstream OAuth cannot be enabled by a precautionary override",
    provider: provider("opencode", "api_key"),
    model: { executionAuth: { status: "authenticated", type: "oauth" } },
    origin: "delegation",
    allowed: false,
  },
  {
    name: "OpenCode verified local model",
    provider: provider("opencode", undefined, { status: "unknown" }),
    model: { executionAuth: { status: "authenticated", type: "local" } },
    origin: "helper",
    allowed: true,
  },
  {
    name: "Pi aggregate inventory does not prove downstream model billing",
    provider: provider("pi", "pi"),
    origin: "background",
    allowed: false,
  },
];

describe.each([false, true])("providerExecutionDenial with relaxed=%s", (relaxed) => {
  it.each(cases)("$name", ({ allowed, ...input }) => {
    const denial = providerExecutionDenial({ ...input, relaxed });
    if (allowed === true || (allowed === "relaxed" && relaxed)) {
      expect(denial).toBeUndefined();
    } else {
      expect(denial).toEqual(expect.any(String));
      expect(denial!.length).toBeGreaterThan(0);
    }
  });
});

it("defaults an absent override to the same restriction as an explicit false", () => {
  const input = {
    provider: provider("antigravity", "oauth-business"),
    origin: "background" as const,
  };
  expect(providerExecutionDenial(input)).toBe(
    providerExecutionDenial({ ...input, relaxed: false }),
  );
});

it.each(["delegation", "background"] as const)(
  "allows authenticated personal Antigravity %s without an override",
  (origin) => {
    expect(
      providerExecutionDenial({ provider: provider("antigravity", "oauth-personal"), origin }),
    ).toBeUndefined();
  },
);
