import {
  ProviderInstanceId,
  ProviderSetupError,
  providerExecutionDenial,
  type ProviderExecutionOrigin,
  type OrchestrationMessageContext,
  type OrchestrationV2ProviderCapabilities,
  type ServerProvider,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";

import type { ProviderWorkspaceSnapshot } from "@t3tools/provider-core/server/driver";

import * as ModelManifest from "../provider/ModelManifest.ts";
import { brokenRuntimeError } from "../provider/providerCompatibility.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import { disallowedDriverReason } from "../policy/managedProviders.ts";
import { ProviderAdapterDriverCreateError } from "@t3tools/provider-core/server/adapterDriver";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";

const isProviderSetupError = Schema.is(ProviderSetupError);

export class ProviderAdapterRegistryLookupError extends Schema.TaggedError<ProviderAdapterRegistryLookupError>()(
  "ProviderAdapterRegistryLookupError",
  {
    instanceId: ProviderInstanceId,
  },
) {
  override get message(): string {
    return `No orchestration provider adapter is registered for ${this.instanceId}.`;
  }
}

export class ProviderAdapterRegistryMetadataError extends Schema.TaggedError<ProviderAdapterRegistryMetadataError>()(
  "ProviderAdapterRegistryMetadataError",
  { instanceId: ProviderInstanceId, cause: Schema.Defect() },
) {}

export const ProviderAdapterRegistryV2Error = Schema.Union([
  ProviderAdapterRegistryLookupError,
  ProviderAdapterRegistryMetadataError,
  ProviderAdapterDriverCreateError,
]);
export type ProviderAdapterRegistryV2Error = typeof ProviderAdapterRegistryV2Error.Type;

export interface ProviderAdapterRegistryV2Shape {
  readonly get: (
    instanceId: ProviderInstanceId,
  ) => Effect.Effect<ProviderAdapter.ProviderAdapterV2["Service"], ProviderAdapterRegistryV2Error>;
  readonly list: () => Effect.Effect<ReadonlyArray<ProviderInstanceId>>;
  readonly executionDenial?: (
    instanceId: ProviderInstanceId,
    input: {
      readonly origin: ProviderExecutionOrigin;
      readonly binding?: OrchestrationMessageContext["executionBinding"];
      readonly fresh?: boolean;
      readonly model?: string;
      readonly cwd?: string;
    },
  ) => Effect.Effect<string | undefined>;
  /** Cached for command decisions; fresh immediately before executing a guest request. */
  readonly canExecuteGuestRequest?: (
    instanceId: ProviderInstanceId,
    options?: { readonly fresh?: boolean },
  ) => Effect.Effect<boolean, ProviderAdapterRegistryV2Error>;
  readonly getMetadata?: (instanceId: ProviderInstanceId) => Effect.Effect<
    {
      readonly driver: ProviderAdapter.ProviderAdapterV2["Service"]["driver"];
      readonly continuationKey: string;
      readonly enabled: boolean;
      readonly capabilities: OrchestrationV2ProviderCapabilities;
    },
    ProviderAdapterRegistryV2Error
  >;
}

export class ProviderAdapterRegistryV2 extends Context.Service<
  ProviderAdapterRegistryV2,
  ProviderAdapterRegistryV2Shape
>()("t3/orchestration-v2/ProviderAdapterRegistry/ProviderAdapterRegistryV2") {}

export const layerFromProviderInstanceRegistry: Layer.Layer<
  ProviderAdapterRegistryV2,
  never,
  | ProviderInstanceRegistry.ProviderInstanceRegistry
  | ModelManifest.ModelManifest
  | ServerSettings.ServerSettingsService
> = Layer.effect(
  ProviderAdapterRegistryV2,
  Effect.gen(function* () {
    const instances = yield* ProviderInstanceRegistry.ProviderInstanceRegistry;
    const manifest = yield* ModelManifest.ModelManifest;
    const settings = yield* ServerSettings.ServerSettingsService;
    return ProviderAdapterRegistryV2.of({
      get: Effect.fn("ProviderAdapterRegistryV2.get")(function (instanceId) {
        return instances.getInstance(instanceId).pipe(
          Effect.flatMap((instance) => {
            if (instance === undefined)
              return new ProviderAdapterRegistryLookupError({ instanceId });
            const adapter = instance.orchestrationAdapter;
            const auth = instance.auth;
            const refuseBroken = Effect.fnUntraced(function* (snapshot: ServerProvider) {
              return snapshot.version
                ? brokenRuntimeError({
                    instanceId,
                    name: snapshot.displayName ?? instance.displayName ?? adapter.driver,
                    version: snapshot.version,
                    advisory: ModelManifest.providerCompatibility(
                      yield* manifest.current,
                      adapter.driver,
                      snapshot.version,
                    ),
                  })
                : undefined;
            });
            return Effect.succeed({
              ...adapter,
              openSession: (input) => {
                const open = Effect.gen(function* () {
                  if (!adapter.checksVersionAtHandshake) {
                    let refused = yield* refuseBroken(yield* instance.snapshot.getSnapshot);
                    // The last probe may predate an update, so look again before refusing.
                    if (refused) refused = yield* refuseBroken(yield* instance.snapshot.refresh);
                    if (refused) return yield* refused;
                  }
                  if (!auth) return yield* adapter.openSession(input);
                  const binding = auth.credentialBinding;
                  const related = binding
                    ? (yield* instances.listInstances).filter(
                        (instance) =>
                          instance.auth?.credentialBinding?.key === binding.key &&
                          instance.auth.credentialBinding.owner === binding.owner,
                      )
                    : [instance];
                  for (const instance of related) {
                    if (
                      instance.auth?.isChangingCredentials &&
                      (yield* instance.auth.isChangingCredentials)
                    )
                      return yield* new ProviderSetupError({
                        instanceId,
                        operation: "session",
                        detail: "This provider's sign-in is changing. Try again after it finishes.",
                      });
                  }
                  let admitted: Effect.Effect<
                    ProviderAdapter.ProviderAdapterV2SessionRuntime,
                    ProviderAdapter.ProviderAdapterV2Error | ProviderSetupError,
                    Scope.Scope
                  > = adapter.openSession(input);
                  // Shared credential changes must interrupt a peer's startup too.
                  for (const peer of related) {
                    if (peer.auth?.withAccess) admitted = peer.auth.withAccess(admitted);
                  }
                  return yield* admitted;
                });
                return open.pipe(
                  Effect.mapError((cause) =>
                    isProviderSetupError(cause)
                      ? new ProviderAdapter.ProviderAdapterOpenSessionError({
                          driver: adapter.driver,
                          providerSessionId: input.providerSessionId,
                          cause,
                        })
                      : cause,
                  ),
                );
              },
            } satisfies ProviderAdapter.ProviderAdapterV2["Service"]);
          }),
        );
      }),
      list: Effect.fn("ProviderAdapterRegistryV2.list")(function () {
        return instances.listInstances.pipe(
          Effect.map((available) => available.map((instance) => instance.instanceId)),
        );
      }),
      executionDenial: Effect.fn("ProviderAdapterRegistry.executionDenial")(
        function* (instanceId, input) {
          const instance = yield* instances.getInstance(instanceId);
          if (!instance?.enabled)
            return "The selected provider instance is unavailable or disabled.";
          if (
            instance.auth?.isChangingCredentials &&
            (yield* instance.auth.isChangingCredentials)
          ) {
            return "The selected provider's authentication is changing. Retry after sign-in finishes.";
          }
          const current = yield* settings.getSettings;
          const managed = disallowedDriverReason(settings.managedPolicy, instance.driverKind);
          if (managed !== undefined) return managed;
          const snapshot: ProviderWorkspaceSnapshot = yield* instance.driverKind === "opencode" &&
          input.cwd &&
          instance.snapshotForCwd
            ? instance.snapshotForCwd(input.cwd)
            : input.fresh
              ? instance.snapshot.refresh
              : instance.snapshot.getSnapshot;
          if (input.origin !== "interactive" && snapshot.workspaceModelsPending) {
            return "The selected workspace model's effective authentication could not be verified. Refresh its configuration before retrying automation.";
          }
          const models = snapshot.workspaceModels
            ? [...snapshot.workspaceModels, ...snapshot.models]
            : snapshot.models;
          const denial = providerExecutionDenial({
            provider: snapshot,
            origin: input.origin,
            relaxed: current.providerAutomationRelaxed[instance.driverKind] === true,
            helperConsent: current.helperTextGenerationEnabled,
            model: models.find((model) => model.slug === input.model),
          });
          if (denial !== undefined) return denial;
          if (
            snapshot.auth.subscriptionSharing === true &&
            (input.binding?.instanceId !== instanceId ||
              !snapshot.auth.executionIdentity ||
              input.binding.identity !== snapshot.auth.executionIdentity)
          ) {
            return "The ChatGPT account or sign-in changed, or this queued request has no owner authorization for it. Send a new request after reviewing the connected account. Existing work is never moved to another account automatically.";
          }
          return undefined;
        },
        Effect.orElseSucceed(
          () =>
            "Could not verify the destination's execution authorization. Refresh its authentication and retry.",
        ),
      ),
      canExecuteGuestRequest: Effect.fn("ProviderAdapterRegistry.canExecuteGuestRequest")(
        function* (instanceId, options) {
          const instance = yield* instances.getInstance(instanceId);
          if (!instance?.enabled) return false;
          if (
            instance.auth?.isChangingCredentials &&
            (yield* instance.auth.isChangingCredentials)
          ) {
            return false;
          }
          const snapshot = yield* options?.fresh
            ? instance.snapshot.refresh
            : instance.snapshot.getSnapshot;
          return (
            snapshot.enabled &&
            snapshot.status !== "error" &&
            snapshot.auth.status === "authenticated" &&
            snapshot.auth.subscriptionSharing !== true &&
            /^api[-_]?key$/i.test(snapshot.auth.type ?? "")
          );
        },
      ),
      getMetadata: Effect.fn("ProviderAdapterRegistry.getMetadata")(function* (instanceId) {
        const instance = yield* instances.getInstance(instanceId);
        if (instance === undefined) {
          return yield* new ProviderAdapterRegistryLookupError({ instanceId });
        }
        const capabilities = yield* instance.orchestrationAdapter
          .getCapabilities()
          .pipe(
            Effect.mapError(
              (cause) => new ProviderAdapterRegistryMetadataError({ instanceId, cause }),
            ),
          );
        return {
          driver: instance.driverKind,
          continuationKey: instance.continuationIdentity.continuationKey,
          enabled: instance.enabled,
          capabilities,
        };
      }),
    });
  }),
);

function makeRegistry(
  adapters: ReadonlyArray<ProviderAdapter.ProviderAdapterV2["Service"]>,
): ProviderAdapterRegistryV2Shape {
  return {
    get: Effect.fn("ProviderAdapterRegistry.get")(function* (instanceId) {
      const adapter = adapters.find((candidate) => candidate.instanceId === instanceId);
      if (!adapter) {
        return yield* new ProviderAdapterRegistryLookupError({ instanceId });
      }
      return adapter;
    }),
    list: () => Effect.succeed(adapters.map((adapter) => adapter.instanceId)),
  };
}

export function layerFromAdapters(
  adapters: ReadonlyArray<ProviderAdapter.ProviderAdapterV2["Service"]>,
): Layer.Layer<ProviderAdapterRegistryV2> {
  return Layer.succeed(
    ProviderAdapterRegistryV2,
    ProviderAdapterRegistryV2.of(makeRegistry(adapters)),
  );
}

export function layerFromAdaptersEffect<R, E>(
  adapters: Effect.Effect<ReadonlyArray<ProviderAdapter.ProviderAdapterV2["Service"]>, E, R>,
): Layer.Layer<ProviderAdapterRegistryV2, E, Exclude<R, Scope.Scope>> {
  return Layer.effect(
    ProviderAdapterRegistryV2,
    adapters.pipe(Effect.map((entries) => ProviderAdapterRegistryV2.of(makeRegistry(entries)))),
  );
}

export function layerSingle(
  adapter: ProviderAdapter.ProviderAdapterV2["Service"],
): Layer.Layer<ProviderAdapterRegistryV2> {
  return layerFromAdapters([adapter]);
}
