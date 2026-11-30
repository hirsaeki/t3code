import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderSessionId,
  ThreadId,
  ProviderSetupError,
  DEFAULT_SERVER_SETTINGS,
  type ServerProvider,
} from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ProviderAuthFlow from "@t3tools/provider-core/server/providerAuthFlow";
import type { ProviderAuthController } from "../provider/ProviderAuthService.ts";
import type { ProviderInstance } from "@t3tools/provider-core/server/driver";
import * as ModelManifest from "../provider/ModelManifest.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as ServerSettings from "../serverSettings.ts";

const driver = ProviderDriverKind.make("codex");
const personalId = ProviderInstanceId.make("codex_personal");
const workId = ProviderInstanceId.make("codex_work");

const makeAdapter = (
  instanceId: ProviderInstanceId,
): ProviderAdapter.ProviderAdapterV2["Service"] =>
  ({
    instanceId,
    driver,
    getCapabilities: () => Effect.die("capabilities are not used by this registry test"),
    planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" }),
    openSession: () => Effect.die("sessions are not used by this registry test"),
  }) as ProviderAdapter.ProviderAdapterV2["Service"];

const makeInstance = (
  instanceId: ProviderInstanceId,
  orchestrationAdapter: ProviderAdapter.ProviderAdapterV2["Service"],
  version: string | null = null,
  refreshedVersion = version,
): ProviderInstance => ({
  instanceId,
  driverKind: driver,
  continuationIdentity: {
    driverKind: driver,
    continuationKey: `codex:test:${instanceId}`,
  },
  displayName: String(instanceId),
  enabled: true,
  snapshot: {
    getSnapshot: Effect.succeed({ version }),
    refresh: Effect.succeed({ version: refreshedVersion }),
  } as unknown as ProviderInstance["snapshot"],
  orchestrationAdapter,
  textGeneration: {} as ProviderInstance["textGeneration"],
});

const personalAdapter = makeAdapter(personalId);
const workAdapter = makeAdapter(workId);
const instances = [
  makeInstance(personalId, personalAdapter),
  makeInstance(workId, workAdapter),
] as const;
const layerInstanceRegistry = Layer.succeed(ProviderInstanceRegistry.ProviderInstanceRegistry, {
  getInstance: (instanceId) =>
    Effect.succeed(instances.find((instance) => instance.instanceId === instanceId)),
  listInstances: Effect.succeed(instances),
  listUnavailable: Effect.succeed([]),
  streamChanges: Stream.empty,
  subscribeChanges: Effect.never,
});
const layerRegistry = ProviderAdapterRegistry.layerFromProviderInstanceRegistry.pipe(
  Layer.provide(ModelManifest.layerTest),
  Layer.provide(ServerSettings.layerTest()),
);
const layerTest = layerRegistry.pipe(Layer.provide(layerInstanceRegistry));

it.effect("routes two configured instances of the same driver independently", () =>
  Effect.gen(function* () {
    const registry = yield* ProviderAdapterRegistry.ProviderAdapterRegistryV2;

    assert.strictEqual((yield* registry.get(personalId)).instanceId, personalId);
    assert.strictEqual((yield* registry.get(workId)).instanceId, workId);
    assert.deepEqual(yield* registry.list(), [personalId, workId]);
  }).pipe(Effect.provide(layerTest)),
);

const openOn = Effect.fn("openOn")(function* (instance: ProviderInstance) {
  const registry = yield* Effect.service(ProviderAdapterRegistry.ProviderAdapterRegistryV2).pipe(
    Effect.provide(
      layerRegistry.pipe(
        Layer.provide(
          Layer.mock(ProviderInstanceRegistry.ProviderInstanceRegistry)({
            getInstance: () => Effect.succeed(instance),
          }),
        ),
      ),
    ),
  );
  return yield* (yield* registry.get(instance.instanceId))
    .openSession({
      threadId: ThreadId.make("gated-thread"),
      providerSessionId: ProviderSessionId.make("gated-session"),
      modelSelection: { instanceId: instance.instanceId, model: "test-model" },
      runtimePolicy: { runtimeMode: "full-access", interactionMode: "default", cwd: "/workspace" },
    })
    .pipe(Effect.exit);
});

it.effect("refuses a session only when a fresh probe still rates the version broken", () =>
  Effect.gen(function* () {
    const opened = { ...personalAdapter, openSession: () => Effect.succeed({} as never) };
    const refused = yield* openOn(makeInstance(personalId, opened, "0.100.0"));
    assert.include(JSON.stringify(refused), "0.100.0 does not work with this T3 Code release");
    // Updated since the last probe.
    assert.isTrue(
      Exit.isSuccess(yield* openOn(makeInstance(personalId, opened, "0.100.0", "0.200.0"))),
    );
    // An adapter that rates the handshake version is not judged on the probe.
    const handshake = { ...opened, checksVersionAtHandshake: true };
    assert.isTrue(Exit.isSuccess(yield* openOn(makeInstance(personalId, handshake, "0.100.0"))));
  }),
);

it.effect(
  "blocks a new session while another instance changes their shared provider credentials",
  () =>
    Effect.gen(function* () {
      const unused = () => Effect.die("unused auth operation");
      const auth: ProviderAuthController = {
        credentialBinding: { owner: "provider", key: "shared-cli" },
        isChangingCredentials: Effect.succeed(false),
        start: unused,
        complete: unused,
        cancel: unused,
        logout: unused,
        subscribe: () => Stream.empty,
      };
      const related = [
        { ...instances[0], auth },
        { ...instances[1], auth: { ...auth, isChangingCredentials: Effect.succeed(true) } },
      ];
      const registry = yield* Effect.service(
        ProviderAdapterRegistry.ProviderAdapterRegistryV2,
      ).pipe(
        Effect.provide(
          layerRegistry.pipe(
            Layer.provide(
              Layer.mock(ProviderInstanceRegistry.ProviderInstanceRegistry)({
                getInstance: (id) =>
                  Effect.succeed(related.find((instance) => instance.instanceId === id)),
                listInstances: Effect.succeed(related),
              }),
            ),
          ),
        ),
      );
      const adapter = yield* registry.get(personalId);
      const error = yield* adapter
        .openSession({
          threadId: ThreadId.make("new-thread"),
          providerSessionId: ProviderSessionId.make("new-session"),
          modelSelection: { instanceId: personalId, model: "test-model" },
          runtimePolicy: {
            runtimeMode: "full-access",
            interactionMode: "default",
            cwd: "/workspace",
          },
        })
        .pipe(Effect.flip);
      assert.instanceOf(error, ProviderAdapter.ProviderAdapterOpenSessionError);
      assert.instanceOf(error.cause, ProviderSetupError);
    }),
);

it.effect("interrupts admitted session startup when a shared peer signs out", () =>
  Effect.gen(function* () {
    const entered = yield* Deferred.make<void>();
    const stopped = yield* Deferred.make<void>();
    const binding = { owner: "provider" as const, key: "shared-cli" };
    const auth = yield* ProviderAuthFlow.make({
      instanceId: personalId,
      credentialBinding: binding,
      methods: Effect.succeed([]),
      authenticate: () => Effect.void,
      logout: Effect.void,
    });
    const peerAuth = yield* ProviderAuthFlow.make({
      instanceId: workId,
      credentialBinding: binding,
      methods: Effect.succeed([]),
      authenticate: () => Effect.void,
      logout: Effect.void,
    });
    const adapter: ProviderAdapter.ProviderAdapterV2["Service"] = {
      ...workAdapter,
      openSession: () =>
        Effect.gen(function* () {
          yield* Deferred.succeed(entered, undefined);
          return yield* Effect.never;
        }).pipe(Effect.ensuring(Deferred.succeed(stopped, undefined))),
    };
    const related = [
      { ...instances[0], auth },
      { ...instances[1], auth: peerAuth, orchestrationAdapter: adapter },
    ];
    const registry = yield* Effect.service(ProviderAdapterRegistry.ProviderAdapterRegistryV2).pipe(
      Effect.provide(
        layerRegistry.pipe(
          Layer.provide(
            Layer.mock(ProviderInstanceRegistry.ProviderInstanceRegistry)({
              getInstance: (id) =>
                Effect.succeed(related.find((instance) => instance.instanceId === id)),
              listInstances: Effect.succeed(related),
            }),
          ),
        ),
      ),
    );
    const guarded = yield* registry.get(workId);
    const startup = yield* guarded
      .openSession({
        threadId: ThreadId.make("shared-startup"),
        providerSessionId: ProviderSessionId.make("shared-session"),
        modelSelection: { instanceId: workId, model: "test-model" },
        runtimePolicy: {
          runtimeMode: "full-access",
          interactionMode: "default",
          cwd: "/workspace",
        },
      })
      .pipe(Effect.forkChild);
    yield* Deferred.await(entered);
    yield* auth.logout(Effect.void);
    yield* Deferred.await(stopped);
    assert.isTrue(Exit.isFailure(yield* Fiber.await(startup)));
  }).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

it.effect.each([
  { status: "authenticated", type: "apiKey", allowed: true },
  { status: "authenticated", type: "api_key", allowed: true },
  { status: "authenticated", type: "api-key", allowed: true },
  { status: "authenticated", type: "chatgpt", allowed: false },
  { status: "authenticated", type: "browser", allowed: false },
  { status: "authenticated", type: undefined, allowed: false },
  { status: "unknown", type: "apiKey", allowed: false },
  { status: "unauthenticated", type: "apiKey", allowed: false },
  { status: "authenticated", type: "apiKey", subscriptionSharing: true, allowed: false },
] as const)("requires known API authentication for guest requests (%j)", (testCase) =>
  Effect.gen(function* () {
    const snapshot = {
      enabled: true,
      status: "ready",
      auth: testCase,
    };
    const instance = {
      ...instances[0],
      snapshot: {
        getSnapshot: Effect.succeed(snapshot),
        refresh: Effect.succeed(snapshot),
      } as unknown as ProviderInstance["snapshot"],
    };
    const registry = yield* Effect.service(ProviderAdapterRegistry.ProviderAdapterRegistryV2).pipe(
      Effect.provide(
        layerRegistry.pipe(
          Layer.provide(
            Layer.mock(ProviderInstanceRegistry.ProviderInstanceRegistry)({
              getInstance: () => Effect.succeed(instance),
            }),
          ),
        ),
      ),
    );
    assert.equal(yield* registry.canExecuteGuestRequest!(personalId), testCase.allowed);
  }),
);

it.effect("rechecks guest API auth after a queued request and refuses changing credentials", () =>
  Effect.gen(function* () {
    let changing = false;
    let refreshes = 0;
    const snapshot = {
      enabled: true,
      status: "ready",
      auth: { status: "authenticated", type: "apiKey" },
    };
    const instance = {
      ...instances[0],
      auth: { isChangingCredentials: Effect.sync(() => changing) } as ProviderAuthController,
      snapshot: {
        getSnapshot: Effect.succeed(snapshot),
        refresh: Effect.sync(() => {
          refreshes += 1;
          return { ...snapshot, auth: { status: "authenticated", type: "chatgpt" } };
        }),
      } as unknown as ProviderInstance["snapshot"],
    };
    const registry = yield* Effect.service(ProviderAdapterRegistry.ProviderAdapterRegistryV2).pipe(
      Effect.provide(
        layerRegistry.pipe(
          Layer.provide(
            Layer.mock(ProviderInstanceRegistry.ProviderInstanceRegistry)({
              getInstance: () => Effect.succeed(instance),
            }),
          ),
        ),
      ),
    );
    assert.isTrue(yield* registry.canExecuteGuestRequest!(personalId));
    assert.equal(refreshes, 0);
    assert.isFalse(yield* registry.canExecuteGuestRequest!(personalId, { fresh: true }));
    assert.equal(refreshes, 1);
    changing = true;
    assert.isFalse(yield* registry.canExecuteGuestRequest!(personalId));
  }),
);

const executionSnapshot = (
  auth: ServerProvider["auth"],
  providerDriver = driver,
): ServerProvider => ({
  instanceId: personalId,
  driver: providerDriver,
  enabled: true,
  installed: true,
  version: null,
  status: "ready",
  auth,
  checkedAt: "2026-11-30T00:00:00.000Z",
  models: [{ slug: "fixture-model", name: "Fixture", isCustom: false, capabilities: null }],
  slashCommands: [],
  skills: [],
});

const executionRegistry = (
  instance: ProviderInstance,
  getSettings: ServerSettings.ServerSettingsService["Service"]["getSettings"] = Effect.succeed(
    DEFAULT_SERVER_SETTINGS,
  ),
) =>
  Effect.service(ProviderAdapterRegistry.ProviderAdapterRegistryV2).pipe(
    Effect.provide(
      ProviderAdapterRegistry.layerFromProviderInstanceRegistry.pipe(
        Layer.provide(
          Layer.mergeAll(
            ModelManifest.layerTest,
            Layer.mock(ServerSettings.ServerSettingsService)({
              getSettings,
              managedPolicy: undefined,
            }),
            Layer.mock(ProviderInstanceRegistry.ProviderInstanceRegistry)({
              getInstance: () => Effect.succeed(instance),
            }),
          ),
        ),
      ),
    ),
  );

it.effect(
  "checks fresh managed account identity instead of reauthorizing an old queued binding",
  () =>
    Effect.gen(function* () {
      const snapshot = executionSnapshot({
        status: "authenticated",
        type: "chatgpt",
        subscriptionSharing: true,
        executionIdentity: "first-account",
      });
      let identity = "first-account";
      let refreshes = 0;
      const registry = yield* executionRegistry({
        ...instances[0],
        snapshot: {
          ...instances[0].snapshot,
          getSnapshot: Effect.succeed(snapshot),
          refresh: Effect.sync(() => {
            refreshes += 1;
            return { ...snapshot, auth: { ...snapshot.auth, executionIdentity: identity } };
          }),
        },
      });
      const request = {
        origin: "interactive" as const,
        binding: { instanceId: personalId, identity: "first-account" },
        fresh: true,
      };
      assert.isUndefined(yield* registry.executionDenial!(personalId, request));
      identity = "replacement-account";
      assert.include(
        (yield* registry.executionDenial!(personalId, request))!,
        "account or sign-in changed",
      );
      assert.isUndefined(
        yield* registry.executionDenial!(personalId, {
          ...request,
          binding: { instanceId: personalId, identity },
        }),
      );
      assert.isDefined(
        yield* registry.executionDenial!(personalId, {
          origin: "interactive",
          fresh: true,
        }),
      );
      assert.equal(refreshes, 4);
    }),
);

it.effect("reads precautionary opt-in again after it is enabled and revoked", () =>
  Effect.gen(function* () {
    const providerDriver = ProviderDriverKind.make("antigravity");
    const snapshot = executionSnapshot(
      { status: "authenticated", type: "oauth-business" },
      providerDriver,
    );
    let relaxed = false;
    const registry = yield* executionRegistry(
      {
        ...instances[0],
        driverKind: providerDriver,
        snapshot: {
          ...instances[0].snapshot,
          getSnapshot: Effect.succeed(snapshot),
          refresh: Effect.succeed(snapshot),
        },
      },
      Effect.sync(() => ({
        ...DEFAULT_SERVER_SETTINGS,
        providerAutomationRelaxed: { antigravity: relaxed },
      })),
    );
    const request = { origin: "background" as const, fresh: true };
    assert.isDefined(yield* registry.executionDenial!(personalId, request));
    relaxed = true;
    assert.isUndefined(yield* registry.executionDenial!(personalId, request));
    relaxed = false;
    assert.isDefined(yield* registry.executionDenial!(personalId, request));
  }),
);

it.effect(
  "uses OpenCode workspace model authentication and refuses unknown or pending metadata",
  () =>
    Effect.gen(function* () {
      const providerDriver = ProviderDriverKind.make("opencode");
      const snapshot = executionSnapshot(
        { status: "authenticated", type: "api_key" },
        providerDriver,
      );
      let auth: ServerProvider["auth"] = { status: "unknown", type: "unknown" };
      let pending = false;
      const directories: string[] = [];
      const registry = yield* executionRegistry({
        ...instances[0],
        driverKind: providerDriver,
        snapshot: {
          ...instances[0].snapshot,
          getSnapshot: Effect.succeed(snapshot),
          refresh: Effect.succeed(snapshot),
        },
        snapshotForCwd: (cwd) =>
          Effect.sync(() => {
            directories.push(cwd);
            return {
              ...snapshot,
              workspaceModels: [{ ...snapshot.models[0]!, executionAuth: auth }],
              workspaceModelsPending: pending,
            };
          }),
      });
      const request = {
        origin: "delegation" as const,
        model: "fixture-model",
        cwd: "/project/selected-worktree",
        fresh: true,
      };
      assert.isDefined(yield* registry.executionDenial!(personalId, request));
      auth = { status: "authenticated", type: "api_key" };
      assert.isUndefined(yield* registry.executionDenial!(personalId, request));
      pending = true;
      assert.include((yield* registry.executionDenial!(personalId, request))!, "workspace model");
      assert.deepEqual(directories, Array(3).fill(request.cwd));
    }),
);
