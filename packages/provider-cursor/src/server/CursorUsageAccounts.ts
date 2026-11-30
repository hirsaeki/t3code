import type { ProviderInstanceId } from "@t3tools/contracts";
import * as ProviderHost from "@t3tools/provider-core/server/ProviderHost";
import type { ProviderUsageScan } from "@t3tools/provider-core/server/usage";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

export class CursorUsageAccounts extends Context.Service<
  CursorUsageAccounts,
  {
    readonly scan: (input: {
      readonly instances: ReadonlyArray<{
        readonly instanceId: ProviderInstanceId;
        readonly environment: NodeJS.ProcessEnv;
      }>;
      readonly windowStartMs: number;
      readonly retentionCutoffMs: number;
      readonly awaitRefresh: boolean;
    }) => Effect.Effect<ReadonlyArray<ProviderUsageScan>>;
    readonly awaitPersisted: Effect.Effect<void>;
    readonly invalidate: (instanceId: ProviderInstanceId) => Effect.Effect<void>;
  }
>()("@t3tools/provider-cursor/server/CursorUsageAccounts") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const host = yield* ProviderHost.ProviderHost;
  // Delete only caches owned by the retired private billing reader, without decoding account data.
  const purge = Effect.forEach(
    [
      "usage-cursor-account-cache.json",
      "usage-cursor-account-cache-v1.json",
      "usage-cursor-account-cache-v2.json",
    ],
    (name) =>
      fileSystem
        .remove(path.join(host.paths.stateDir, name), { force: true })
        .pipe(
          Effect.catchCause(() =>
            Effect.logWarning("A retired Cursor account cache could not be removed."),
          ),
        ),
    { discard: true },
  );
  yield* purge;
  return CursorUsageAccounts.of({
    scan: Effect.fn("CursorUsageAccounts.scan")(({ instances }) =>
      purge.pipe(
        Effect.as(
          instances.length === 0
            ? []
            : [
                {
                  dir: "cursor-account",
                  files: null,
                  status: "missing" as const,
                  message:
                    "Cursor account history is unavailable here. Check https://cursor.com/dashboard.",
                },
              ],
        ),
      ),
    ),
    awaitPersisted: purge,
    invalidate: Effect.fn("CursorUsageAccounts.invalidate")(() => purge),
  });
});

export const layer = Layer.effect(CursorUsageAccounts, make);
