import { assert, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  ProviderDriverKind,
  ProviderInstanceId,
  type ManagedPolicySummary,
  type ServerProvider,
} from "@t3tools/contracts";
import type { ProviderInstance } from "@t3tools/provider-core/server/driver";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as TextGenerationOperations from "@t3tools/provider-core/server/textGenerationOperations";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ProviderInstallationGate from "../provider/ProviderInstallationGate.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as SourceControlProviderRegistry from "../sourceControl/SourceControlProviderRegistry.ts";
import * as TextGeneration from "./TextGeneration.ts";
import * as TextGenerators from "./TextGenerators.ts";

const selectedId = ProviderInstanceId.make("selected-account");
const alternateId = ProviderInstanceId.make("alternate-account");
const apiId = ProviderInstanceId.make("explicit-api");
const driver = ProviderDriverKind.make("codex");

const makeFixture = Effect.fn("TextGeneration.test.makeFixture")(function* (
  state: "quota" | "disabled",
  helpersEnabled = true,
  managedPolicy?: ManagedPolicySummary,
) {
  const calls: string[] = [];
  const orchestrationAdapter = yield* ProviderAdapter.ProviderAdapterV2.pipe(
    Effect.provide(
      Layer.mock(ProviderAdapter.ProviderAdapterV2)({ instanceId: selectedId, driver }),
    ),
  );
  const runner: TextGenerationOperations.Runner = (request) => {
    calls.push(request.modelSelection.instanceId);
    return TextGenerationOperations.decodeJsonReply(
      request,
      "Fixture",
      JSON.stringify({ branch: request.modelSelection.instanceId }),
    );
  };
  const instances = [selectedId, alternateId].map((instanceId): ProviderInstance => {
    const snapshot: ServerProvider = {
      instanceId,
      driver,
      enabled: instanceId !== selectedId || state !== "disabled",
      installed: true,
      version: null,
      status: "ready",
      auth: { status: "authenticated", type: "chatgpt" },
      checkedAt: "2026-01-01T00:00:00.000Z",
      models: [{ slug: "fixture-model", name: "Fixture", isCustom: false, capabilities: null }],
      slashCommands: [],
      skills: [],
      ...(instanceId === selectedId
        ? {
            usageLimits: {
              checkedAt: "2026-01-01T00:00:00.000Z",
              windows: [{ id: "primary", kind: "session", label: "Plan", usedPercent: 100 }],
            },
          }
        : {}),
    };
    return {
      instanceId,
      driverKind: driver,
      continuationIdentity: { driverKind: driver, continuationKey: instanceId },
      displayName: undefined,
      enabled: snapshot.enabled,
      snapshot: {
        getSnapshot: Effect.succeed(snapshot),
        refresh: Effect.succeed(snapshot),
        streamChanges: Stream.empty,
        applyUsageLimits: () => Effect.void,
        resolveMaintenance: () => Effect.die("unused"),
      },
      orchestrationAdapter,
      textGeneration: TextGenerationOperations.fromRunner("Fixture", runner),
    };
  });
  const service = yield* TextGeneration.make.pipe(
    Effect.provide(
      Layer.mergeAll(
        Layer.mock(ProviderInstanceRegistry.ProviderInstanceRegistry)({
          listInstances: Effect.succeed(instances),
          getInstance: (id) => Effect.succeed(instances.find((entry) => entry.instanceId === id)),
        }),
        Layer.mock(ServerSettings.ServerSettingsService)({
          managedPolicy,
          getSettings: Effect.succeed({
            ...DEFAULT_SERVER_SETTINGS,
            helperTextGenerationEnabled: helpersEnabled,
            defaultModelSelection: { instanceId: alternateId, model: "fixture-model" },
            textGenerators: {
              [apiId]: {
                kind: "openaiCompatible",
                enabled: true,
                baseUrl: "https://api.example.test",
                apiKey: "",
              },
            },
            providerInstances: {
              [selectedId]: { driver, enabled: state !== "disabled", config: {} },
              [alternateId]: { driver, enabled: true, config: {} },
            },
          }),
        }),
        Layer.mock(SourceControlProviderRegistry.SourceControlProviderRegistry)({
          resolveLink: () => Effect.die("unused"),
        }),
        ProviderInstallationGate.layer,
        Layer.mock(TextGenerators.TextGenerators)({
          runner: (id) => Effect.succeed(id === apiId ? runner : undefined),
        }),
      ),
    ),
  );
  return { service, calls };
});

it.effect("an exhausted subscription does not invoke another signed-in account", () =>
  Effect.gen(function* () {
    const { service, calls } = yield* makeFixture("quota");
    const error = yield* service
      .generateBranchName({
        cwd: process.cwd(),
        message: "Name a branch",
        modelSelection: { instanceId: selectedId, model: "fixture-model" },
      })
      .pipe(Effect.flip);
    assert.include(error.detail, "usage limit");
    assert.deepEqual(calls, []);
    for (const instanceId of [alternateId, apiId]) {
      const result = yield* service.generateBranchName({
        cwd: process.cwd(),
        message: "Name a branch",
        modelSelection: { instanceId, model: "fixture-model" },
      });
      assert.equal(result.branch, instanceId);
    }
    assert.deepEqual(calls, [alternateId, apiId]);
  }),
);

it.effect("does not reroute a disabled helper to another signed-in account", () =>
  Effect.gen(function* () {
    const { service, calls } = yield* makeFixture("disabled");
    const error = yield* service
      .generateBranchName({
        cwd: process.cwd(),
        message: "Name a branch",
        modelSelection: { instanceId: selectedId, model: "fixture-model" },
      })
      .pipe(Effect.flip);
    assert.include(error.detail, "disabled");
    assert.deepEqual(calls, []);
  }),
);

it.effect("a provider policy stops helpers before a stale ready provider or API can run", () =>
  Effect.gen(function* () {
    const { service, calls } = yield* makeFixture("quota", true, {
      organization: "Example Corp",
      lockedSettings: [],
      limits: { providers: { allowedDrivers: [ProviderDriverKind.make("claudeAgent")] } },
    });
    for (const instanceId of [selectedId, alternateId, apiId]) {
      const error = yield* service
        .generateBranchName({
          cwd: process.cwd(),
          message: "Private branch context",
          modelSelection: { instanceId, model: "fixture-model" },
        })
        .pipe(Effect.flip);
      assert.include(error.detail, "Example Corp's policy does not allow");
    }
    assert.deepEqual(calls, []);
    const allowed = yield* makeFixture("quota", true, {
      organization: "Example Corp",
      lockedSettings: [],
      limits: { providers: { allowedDrivers: [driver] } },
    });
    const result = yield* allowed.service.generateBranchName({
      cwd: process.cwd(),
      message: "Name a branch",
      modelSelection: { instanceId: alternateId, model: "fixture-model" },
    });
    assert.equal(result.branch, alternateId);
    assert.deepEqual(allowed.calls, [alternateId]);
  }),
);

it.effect("disabled helpers use a local title and make no model calls for any operation", () =>
  Effect.gen(function* () {
    assert.equal(DEFAULT_SERVER_SETTINGS.helperTextGenerationEnabled, false);
    const { service, calls } = yield* makeFixture("quota", false);
    const common = {
      cwd: process.cwd(),
      modelSelection: { instanceId: alternateId, model: "fixture-model" },
    };
    assert.deepEqual(
      yield* service.generateThreadTitle({
        ...common,
        message: "USER:\nKeep this local\nPrivate code follows",
      }),
      { title: "Keep this local" },
    );
    const errors = yield* Effect.all([
      service.generateBranchName({ ...common, message: "private prompt" }).pipe(Effect.flip),
      service
        .generateCommitMessage({
          ...common,
          branch: "main",
          stagedSummary: "private",
          stagedPatch: "private diff",
        })
        .pipe(Effect.flip),
      service
        .generatePrContent({
          ...common,
          baseBranch: "main",
          headBranch: "feature",
          commitSummary: "private",
          diffSummary: "private",
          diffPatch: "private",
        })
        .pipe(Effect.flip),
      service
        .generateReviewGuide({
          ...common,
          projectCwd: process.cwd(),
          number: 1,
          title: "private",
          description: "private",
          baseBranch: "main",
          baseCommit: "fixture",
          settledReview: "private",
        })
        .pipe(Effect.flip),
      service
        .generateTranscriptionPostProcessing({ ...common, prompt: "private speech" })
        .pipe(Effect.flip),
    ]);
    for (const error of errors) assert.include(error.detail, "off");
    assert.deepEqual(calls, []);
  }),
);
