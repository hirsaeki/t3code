import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts";
import * as ProviderHost from "@t3tools/provider-core/server/ProviderHost";
import * as TestProviderHost from "@t3tools/provider-testing/TestProviderHost";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as HttpClient from "effect/http/HttpClient";

import * as CursorUsageAccounts from "./CursorUsageAccounts.ts";

it.effect("purges only retired account caches and never reads credentials or private billing", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const host = yield* ProviderHost.ProviderHost;
    const names = [
      "usage-cursor-account-cache.json",
      "usage-cursor-account-cache-v1.json",
      "usage-cursor-account-cache-v2.json",
    ];
    const nativeCredentials = path.join(host.paths.stateDir, "native-credentials.json");
    yield* fs.writeFileString(nativeCredentials, "native-secret");
    const preservedEntries = (yield* fs.readDirectory(host.paths.stateDir)).toSorted();
    for (const name of names) {
      yield* fs.writeFileString(path.join(host.paths.stateDir, name), "malformed-personal-cache");
    }
    const context = yield* Layer.build(
      CursorUsageAccounts.layer.pipe(
        Layer.provide(
          Layer.succeed(ProviderHost.ProviderHost, {
            ...host,
            credentials: () => Effect.die("must not read credentials"),
          }),
        ),
        Layer.provide(
          Layer.succeed(FileSystem.FileSystem, {
            ...fs,
            readFileString: () => Effect.die("must not read native credentials or account caches"),
          }),
        ),
      ),
    );
    const accounts = Context.get(context, CursorUsageAccounts.CursorUsageAccounts);
    for (const name of names)
      assert.isFalse(yield* fs.exists(path.join(host.paths.stateDir, name)));
    const input = { windowStartMs: 0, retentionCutoffMs: 0, awaitRefresh: true };
    assert.deepStrictEqual(yield* accounts.scan({ ...input, instances: [] }), []);
    const sources = yield* accounts.scan({
      ...input,
      instances: [
        {
          instanceId: ProviderInstanceId.make("cursor"),
          environment: {
            CURSOR_API_KEY: "synthetic-key",
            CURSOR_AUTH_TOKEN: "synthetic-native-token",
          },
        },
      ],
    });
    assert.strictEqual(sources.length, 1);
    assert.strictEqual(sources[0]?.status, "missing");
    assert.strictEqual(sources[0]?.files, null);
    assert.include(sources[0]?.message ?? "", "https://cursor.com/dashboard");
    yield* fs.writeFileString(path.join(host.paths.stateDir, names[2]!), "legacy-data");
    yield* accounts.invalidate(ProviderInstanceId.make("cursor"));
    yield* accounts.awaitPersisted;
    assert.deepStrictEqual(
      (yield* fs.readDirectory(host.paths.stateDir)).toSorted(),
      preservedEntries,
    );
    assert.strictEqual(yield* fs.readFileString(nativeCredentials), "native-secret");
  }).pipe(
    Effect.scoped,
    Effect.provide(
      Layer.mergeAll(
        TestProviderHost.layer().pipe(Layer.provideMerge(NodeServices.layer)),
        Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make(() => Effect.die("must not request private billing")),
        ),
      ),
    ),
  ),
);
