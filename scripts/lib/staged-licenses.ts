import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { resolveSpawnCommand } from "@t3tools/shared/shell";
import {
  generateCargoLicenseManifest,
  writeStagedThirdPartyLicenses,
  type ThirdPartyLicenseEntry,
} from "./third-party-licenses.ts";

const decodeJsonString = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));
const encodeJsonString = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

class DistributionLicenseError extends Schema.TaggedError<DistributionLicenseError>()(
  "DistributionLicenseError",
  { artifact: Schema.String, cause: Schema.Defect() },
) {
  override get message(): string {
    return `Cannot distribute ${this.artifact}: license inventory is incomplete (${String(this.cause)}).`;
  }
}

/** Run after installation, while the staged dependency manifests are still present. */
export const stageDistributionNotices = Effect.fn("stageDistributionNotices")(function* (input: {
  readonly repoRoot: string;
  readonly stageDirectory: string;
  readonly bundle: string;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.copyFile(
    path.join(input.repoRoot, "LICENSE"),
    path.join(input.stageDirectory, "LICENSE"),
  );
  yield* Effect.tryPromise({
    try: () =>
      writeStagedThirdPartyLicenses({
        stageDirectory: input.stageDirectory,
        configFile: path.join(input.repoRoot, "third-party-licenses.config.json"),
        bundle: input.bundle,
      }),
    catch: (cause) => new DistributionLicenseError({ artifact: input.bundle, cause }),
  });
});

/** Cargo's locked, target-filtered graph supplies the exact versions and crate source notices. */
export const stageCargoNotices = Effect.fn("stageCargoNotices")(function* (input: {
  readonly repoRoot: string;
  readonly manifestPath: string;
  readonly targets: readonly string[];
  readonly destinationDirectory: string;
  readonly bundle: string;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const entries = new Map<string, ThirdPartyLicenseEntry>();
  for (const target of input.targets) {
    const command = yield* resolveSpawnCommand("cargo", [
      "metadata",
      "--locked",
      "--format-version",
      "1",
      "--filter-platform",
      target,
      "--manifest-path",
      input.manifestPath,
    ]);
    const stdout = yield* spawner.string(
      ChildProcess.make(command.command, command.args, {
        cwd: input.repoRoot,
        shell: command.shell,
      }),
    );
    const metadata = yield* decodeJsonString(stdout).pipe(
      Effect.mapError((cause) => new DistributionLicenseError({ artifact: input.bundle, cause })),
    );
    const manifest = yield* Effect.tryPromise({
      try: () =>
        generateCargoLicenseManifest({
          metadata,
          configFile: path.join(input.repoRoot, "third-party-licenses.config.json"),
          bundle: input.bundle,
        }),
      catch: (cause) => new DistributionLicenseError({ artifact: input.bundle, cause }),
    });
    for (const entry of manifest.entries) entries.set(`${entry.name}@${entry.version}`, entry);
  }
  yield* fs.makeDirectory(input.destinationDirectory, { recursive: true });
  yield* fs.writeFileString(
    path.join(input.destinationDirectory, "third-party-licenses.json"),
    `${yield* encodeJsonString({ schemaVersion: 1, entries: [...entries.values()] })}\n`,
  );
});
