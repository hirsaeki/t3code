import { render } from "../../../test/render";
import {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type UnifiedSettings,
} from "@t3tools/contracts";
import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import { StrictMode, type ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "../../index.css";
import { mergeEnvironmentSettings } from "../../hooks/useSettings";
import type { ScopedSettingsPatch } from "./scopedSettings";

type WritingStyle = typeof DEFAULT_UNIFIED_SETTINGS.sourceControlWritingStyle;
const state = vi.hoisted(() => ({
  styles: [] as WritingStyle[],
  settings: undefined as UnifiedSettings | undefined,
  providers: [] as ServerProvider[],
  updateSettings: vi.fn<(patch: ScopedSettingsPatch) => void>(),
}));

vi.mock(import("@tanstack/react-router"), async (original) => ({
  ...(await original()),
  useNavigate: (() => vi.fn()) as never,
}));
vi.mock(import("./useScopedSettings"), async (original) => ({
  ...(await original()),
  useScopedSettings: (() => ({
    ...DEFAULT_UNIFIED_SETTINGS,
    ...state.settings,
    sourceControlWritingStyle: state.styles[0],
  })) as never,
  useScopedSettingsMixed: (keys) =>
    state.styles.length > 1 &&
    !keys.includes("reviewGuidesEnabled") &&
    JSON.stringify(state.styles[0]) !== JSON.stringify(state.styles[1]),
  useUpdateScopedSettings: () => state.updateSettings,
}));
vi.mock(import("./SettingsScopeContext"), async (original) => ({
  ...(await original()),
  useSettingsScope: (() => ({
    scope: { kind: "all", environmentIds: [] },
    environment: state.settings
      ? { environmentId: EnvironmentId.make("local"), serverConfig: { settings: state.settings } }
      : null,
    connectedEnvironments: state.settings ? [{ environmentId: EnvironmentId.make("local") }] : [],
    targets: state.styles.map((style) => ({
      environmentId: EnvironmentId.make("local"),
      projectId: null,
      settings: {
        ...DEFAULT_UNIFIED_SETTINGS,
        ...state.settings,
        sourceControlWritingStyle: style,
      },
    })),
    target: null,
  })) as never,
}));
vi.mock(import("../../state/environments"), async (original) => ({
  ...(await original()),
  useEnvironmentProviders: () => new Map([[EnvironmentId.make("local"), state.providers]]),
  useEnvironments: (() => ({
    environments: state.settings
      ? [{ environmentId: EnvironmentId.make("local"), serverConfig: { settings: state.settings } }]
      : [],
  })) as never,
}));
vi.mock(import("../../textGenerators"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    // These interactions choose coding agents; do not fetch the unrelated API model catalog.
    useTextGenerationTargets: (input) =>
      actual.useTextGenerationTargets({ ...input, environmentId: null }),
  };
});
vi.mock(import("./settingsLayout"), async (original) => ({
  ...(await original()),
  SettingsRow: ({ title, control, resetAction, children }) => (
    <div>
      <h3>{title}</h3>
      {control}
      {resetAction}
      {children}
    </div>
  ),
  SettingsSection: (({ children }: { children: ReactNode }) => children) as never,
}));

import { SourceControlWritingSettingsSection } from "./SourceControlWritingSettings";

const resetButton = (label: string) =>
  page.getByRole("button", { name: `Reset ${label} to default` });

const content = () => (
  <StrictMode>
    <SourceControlWritingSettingsSection />
  </StrictMode>
);

async function setup(settings?: UnifiedSettings) {
  state.settings = settings;
  state.providers = settings
    ? [
        {
          instanceId: ProviderInstanceId.make("codex"),
          driver: ProviderDriverKind.make("codex"),
          displayName: "Test coding agent",
          enabled: true,
          installed: true,
          version: null,
          status: "ready",
          auth: { status: "authenticated", type: "chatgpt" },
          checkedAt: "2026-01-01T00:00:00.000Z",
          models: [
            { slug: "first", name: "First model", isCustom: false, capabilities: null },
            { slug: "second", name: "Second model", isCustom: false, capabilities: null },
          ],
          slashCommands: [],
          skills: [],
        },
      ]
    : [];
  state.styles = settings
    ? [settings.sourceControlWritingStyle]
    : [
        {
          ...DEFAULT_UNIFIED_SETTINGS.sourceControlWritingStyle,
          mode: "custom",
          customInstructions: "First environment instructions",
          followChangeRequestTemplates: true,
        },
        {
          ...DEFAULT_UNIFIED_SETTINGS.sourceControlWritingStyle,
          mode: "custom",
          customInstructions: "Second environment instructions",
          followChangeRequestTemplates: false,
        },
      ];
  state.updateSettings.mockReset();
  const screen = await render(content());
  state.updateSettings.mockImplementation((patch) => {
    state.styles = state.styles.map((style) => ({ ...style, ...patch.sourceControlWritingStyle }));
    if (state.settings) {
      state.settings = mergeEnvironmentSettings(
        applyServerSettingsPatch(state.settings, patch),
        state.settings,
      );
    }
    void screen.rerender(content());
  });
  return screen;
}

describe("mixed source control instructions", () => {
  it("resets mixed template preferences without replacing each environment's instructions", async () => {
    await using _screen = await setup();
    const initialInstructions = state.styles.map(({ mode, customInstructions }) => ({
      mode,
      customInstructions,
    }));

    await userEvent.click(page.getByRole("button", { name: "Advanced" }));
    // Mid-open, Playwright scrolls the clipped panel to reach the button, then the growing panel
    // shifts it between press and release and the click misses. Wait until the panel shows it.
    await expect.element(resetButton("pull request templates")).toBeInViewport({ ratio: 1 });
    await userEvent.click(resetButton("pull request templates"));

    expect(state.updateSettings).toHaveBeenCalledTimes(1);
    expect(state.styles.map((style) => style.followChangeRequestTemplates)).toEqual([
      DEFAULT_UNIFIED_SETTINGS.sourceControlWritingStyle.followChangeRequestTemplates,
      DEFAULT_UNIFIED_SETTINGS.sourceControlWritingStyle.followChangeRequestTemplates,
    ]);
    expect(
      state.styles.map(({ mode, customInstructions }) => ({ mode, customInstructions })),
    ).toEqual(initialInstructions);
  });
});

describe("explicit source control model choices", () => {
  it("lets an API writer choose a coding agent for review guides without changing the writer", async () => {
    const apiSelection = { instanceId: ProviderInstanceId.make("api"), model: "api-model" };
    await using _screen = await setup({
      ...DEFAULT_UNIFIED_SETTINGS,
      reviewGuidesEnabled: true,
      textGenerationModelSelection: apiSelection,
      sourceControlWriterModelSelection: apiSelection,
      textGenerators: {
        [apiSelection.instanceId]: {
          kind: "openaiCompatible",
          baseUrl: "https://api.example/v1",
          apiKey: "",
          enabled: true,
        },
      },
    });

    expect(state.updateSettings).not.toHaveBeenCalled();
    await expect
      .element(page.getByRole("switch", { name: "Use a separate review guide model" }))
      .toBeDisabled();
    await userEvent.click(page.getByRole("button", { name: "Review guide model", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Test coding agent", exact: true }));
    await userEvent.click(page.getByRole("option", { name: /Second model/ }));

    expect(state.settings?.reviewGuideModelSelection).toEqual({
      instanceId: "codex",
      model: "second",
    });
    expect(state.settings?.sourceControlWriterModelSelection).toEqual(apiSelection);
    expect(state.settings?.textGenerationModelSelection).toEqual(apiSelection);
  });

  it.each([null, { instanceId: ProviderInstanceId.make("codex"), model: "first" }])(
    "allows an explicit writer choice when the inherited provider is missing (writer: %j)",
    async (writer) => {
      const missingSelection = {
        instanceId: ProviderInstanceId.make("retired"),
        model: "retired-model",
      };
      await using _screen = await setup({
        ...DEFAULT_UNIFIED_SETTINGS,
        textGenerationModelSelection: missingSelection,
        sourceControlWriterModelSelection: writer,
      });

      expect(state.updateSettings).not.toHaveBeenCalled();
      await userEvent.click(page.getByRole("button", { name: "Advanced" }));
      const picker = page.getByRole("button", { name: "Source control writer model", exact: true });
      await expect.element(picker).toBeInViewport({ ratio: 1 });
      await expect
        .element(page.getByText("No text generation providers available."))
        .not.toBeInTheDocument();
      await userEvent.click(picker);
      await userEvent.click(page.getByRole("button", { name: "Test coding agent", exact: true }));
      await userEvent.click(page.getByRole("option", { name: /Second model/ }));

      expect(state.settings?.sourceControlWriterModelSelection).toEqual({
        instanceId: "codex",
        model: "second",
      });
      expect(state.settings?.textGenerationModelSelection).toEqual(missingSelection);
    },
  );
});
