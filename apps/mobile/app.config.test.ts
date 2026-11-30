import { afterEach, expect, it, vi } from "vite-plus/test";

import appleAppSiteAssociation from "../web/public/.well-known/apple-app-site-association.json";
import assetLinks from "../web/public/.well-known/assetlinks.json";

const { loadRepoEnv } = vi.hoisted(() => ({
  loadRepoEnv: vi.fn<() => Record<string, string | undefined>>(),
}));

// Keep config parsing independent of local env files and build credentials.
vi.mock("../../scripts/lib/public-config.ts", () => ({ loadRepoEnv }));

afterEach(() => {
  vi.unstubAllEnvs();
});

async function loadConfig(
  variant: string | undefined,
  environment: Record<string, string | undefined> = {},
) {
  vi.resetModules();
  const values = { ...environment, APP_VARIANT: variant };
  for (const [name, value] of Object.entries(values)) {
    vi.stubEnv(name, value);
  }
  loadRepoEnv.mockReturnValue(values);
  return (await import("./app.config.ts")).default;
}

it.each(["prod", ""])("rejects APP_VARIANT=%j before selecting production IDs", async (value) => {
  await expect(loadConfig(value)).rejects.toThrow(
    "APP_VARIANT must be development, preview, or production.",
  );
});

it("ships no app-link associations before the fork operator configures them", () => {
  expect(appleAppSiteAssociation.applinks.details).toEqual([]);
  expect(assetLinks).toEqual([]);
});

it.each([
  [undefined, "com.hirsaeki.t3fork"],
  ["development", "com.hirsaeki.t3fork.dev"],
  ["preview", "com.hirsaeki.t3fork.preview"],
  ["production", "com.hirsaeki.t3fork"],
])("isolates the fork's default configuration for APP_VARIANT=%j", async (value, identifier) => {
  const config = await loadConfig(value);
  expect(config.ios?.bundleIdentifier).toBe(identifier);
  expect(config.android?.package).toBe(identifier);
  expect(config.ios?.appleTeamId).toBeUndefined();
  expect(config.ios?.associatedDomains).toEqual([]);
  expect(config.android?.intentFilters).toEqual([]);
  expect(config.updates?.enabled).toBe(false);
  expect(config.updates?.url).toBeUndefined();
  expect(config.extra?.eas).toEqual({ observe: { endpointUrl: "https://observe.invalid" } });
  expect(config.extra?.observability.crashReportingEnabled).toBe(false);
});

it.each([
  [true, false],
  [false, true],
])(
  "uses explicit fork services with independent updates=%j and diagnostics=%j",
  async (updatesEnabled, diagnosticsEnabled) => {
    const projectId = "11111111-2222-4333-8444-555555555555";
    const config = await loadConfig("production", {
      T3_FORK_EXPO_PROJECT_ID: projectId,
      T3_FORK_EXPO_OWNER: "fork-owner",
      T3_FORK_APP_HOST: "app.example.test",
      T3_FORK_PASSKEY_RP_ID: "auth.example.test",
      T3CODE_APPLE_TEAM_ID: "FORKTEAM12",
      T3CODE_RELAY_URL: "https://relay.example.test",
      T3CODE_MOBILE_UPDATES_ENABLED: updatesEnabled ? "1" : "0",
      T3CODE_MOBILE_DIAGNOSTICS_ENABLED: diagnosticsEnabled ? "true" : "false",
    });
    expect(config.owner).toBe("fork-owner");
    expect(config.ios?.appleTeamId).toBe("FORKTEAM12");
    expect(config.ios?.associatedDomains).toEqual([
      "applinks:auth.example.test",
      "webcredentials:auth.example.test",
      "applinks:app.example.test",
    ]);
    expect(config.android?.intentFilters?.[0]?.data).toEqual([
      { scheme: "https", host: "app.example.test", pathPrefix: "/threads/" },
    ]);
    expect(config.updates?.enabled).toBe(updatesEnabled);
    expect(config.updates?.url).toBe(`https://u.expo.dev/${projectId}`);
    expect(config.extra?.eas).toEqual({
      projectId,
      observe: {
        endpointUrl: diagnosticsEnabled
          ? "https://relay.example.test/v1/mobile/observe"
          : "https://observe.invalid",
      },
    });
    expect(config.extra?.observability.crashReportingEnabled).toBe(diagnosticsEnabled);
  },
);
