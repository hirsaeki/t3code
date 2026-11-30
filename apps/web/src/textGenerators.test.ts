import {
  DEFAULT_SERVER_SETTINGS,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  nextTextGeneratorId,
  textGenerationPolicyDisabledReason,
  textGeneratorBrand,
} from "./textGenerators";

function helperProvider(
  driver: string,
  auth: ServerProvider["auth"],
  models: ServerProvider["models"] = [],
): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(driver),
    driver: ProviderDriverKind.make(driver),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth,
    checkedAt: "2026-11-30T00:00:00.000Z",
    models,
    slashCommands: [],
    skills: [],
  };
}

describe("textGenerationPolicyDisabledReason", () => {
  it("keeps mandatory helper restrictions when its precautionary switch is enabled", () => {
    const provider = helperProvider("antigravity", {
      status: "authenticated",
      type: "oauth-personal",
    });
    expect(
      textGenerationPolicyDisabledReason(
        {
          ...DEFAULT_SERVER_SETTINGS,
          providerAutomationRelaxed: { [ProviderDriverKind.make("antigravity")]: true },
        },
        [provider],
        provider.instanceId,
        "gemini-pro",
      ),
    ).toEqual(expect.any(String));
  });

  it("uses the selected OpenCode route rather than the aggregate account", () => {
    const provider = helperProvider("opencode", { status: "authenticated", type: "api_key" }, [
      {
        slug: "local/model",
        name: "Local model",
        isCustom: false,
        capabilities: {},
        executionAuth: { status: "authenticated", type: "local" },
      },
      {
        slug: "remote/model",
        name: "Unverified model",
        isCustom: false,
        capabilities: {},
        executionAuth: { status: "unknown" },
      },
    ]);
    expect(
      textGenerationPolicyDisabledReason(
        DEFAULT_SERVER_SETTINGS,
        [provider],
        provider.instanceId,
        "local/model",
      ),
    ).toBeNull();
    expect(
      textGenerationPolicyDisabledReason(
        DEFAULT_SERVER_SETTINGS,
        [provider],
        provider.instanceId,
        "remote/model",
      ),
    ).toEqual(expect.any(String));
  });

  it("allows selecting a current managed account before the separate helper enable action", () => {
    const provider = helperProvider("codex", {
      status: "authenticated",
      type: "chatgpt",
      subscriptionSharing: true,
      executionIdentity: "current-account",
    });
    expect(DEFAULT_SERVER_SETTINGS.helperTextGenerationEnabled).toBe(false);
    expect(
      textGenerationPolicyDisabledReason(
        DEFAULT_SERVER_SETTINGS,
        [provider],
        provider.instanceId,
        "gpt-5",
      ),
    ).toBeNull();
  });
});

describe("nextTextGeneratorId", () => {
  it("skips ids that would make a selection name another target", () => {
    const settings = {
      providerInstances: {
        [ProviderInstanceId.make("openai")]: { driver: ProviderDriverKind.make("codex") },
      },
      textGenerators: {
        [ProviderInstanceId.make("openai-2")]: {
          kind: "openaiCompatible" as const,
          baseUrl: "https://api.openai.com/v1",
          apiKey: "",
          enabled: true,
        },
      },
    };
    const providers = [{ instanceId: ProviderInstanceId.make("openai-3") }];

    expect(nextTextGeneratorId("openai", settings, providers)).toBe("openai-4");
    // A driver's default instance id is taken even before it has a snapshot or config.
    expect(nextTextGeneratorId("cursor", settings, [])).toBe("cursor-2");
    expect(nextTextGeneratorId("openrouter", settings, providers)).toBe("openrouter");
  });
});

describe("textGeneratorBrand", () => {
  it.each([
    ["anthropic", "https://proxy.example/v1", "anthropic"],
    ["openaiCompatible", "https://openrouter.ai/api/v1", "openrouter"],
    ["openaiCompatible", "https://api.openai.com/v1", "openai"],
    ["openaiCompatible", "http://localhost:11434/v1", "ollama"],
    ["openaiCompatible", "http://localhost:1234/v1", "openaiCompatible"],
  ] as const)("%s at %s shows the %s icon", (kind, baseUrl, brand) => {
    expect(textGeneratorBrand({ kind, baseUrl })).toBe(brand);
  });
});
