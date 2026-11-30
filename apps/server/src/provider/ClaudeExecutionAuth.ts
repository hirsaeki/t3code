import type { Options as ClaudeQueryOptions } from "@anthropic-ai/claude-agent-sdk";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { spawnAndCollect } from "@t3tools/provider-core/server/snapshotProbe";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import { makePrivateFiles } from "../auth/privateFile.ts";

export const ClaudeExecutionAuthReason = Schema.Literals([
  "subscription",
  "unauthenticated",
  "unknown",
]);

export function claudeExecutionAuthMessage(reason: typeof ClaudeExecutionAuthReason.Type): string {
  const explanation =
    reason === "subscription"
      ? "This Claude integration embeds the Agent SDK and cannot route Claude subscription credentials."
      : reason === "unauthenticated"
        ? "Claude is not authenticated for this execution."
        : "Claude's effective authentication could not be verified for this execution.";
  return `${explanation} Configure this instance with an explicitly selected Anthropic API or supported cloud account, or use the unmodified Claude Code CLI directly. Relaxing application policy does not override this boundary.`;
}

export class ClaudeExecutionAuthError extends Schema.TaggedError<ClaudeExecutionAuthError>()(
  "ClaudeExecutionAuthError",
  { reason: ClaudeExecutionAuthReason },
) {
  override get message(): string {
    return claudeExecutionAuthMessage(this.reason);
  }
}

export const isClaudeExecutionAuthError = Schema.is(ClaudeExecutionAuthError);

type ClaudeExecutionAuthInput = Pick<
  ClaudeQueryOptions,
  | "pathToClaudeCodeExecutable"
  | "executable"
  | "executableArgs"
  | "env"
  | "cwd"
  | "settings"
  | "settingSources"
  | "extraArgs"
>;
export type ClaudeExecutionAuthRoute = "api" | "cloud";

const AuthStatus = Schema.Struct({
  loggedIn: Schema.Boolean,
  authMethod: Schema.String,
  apiProvider: Schema.optionalKey(Schema.String),
});
const decodeAuthStatus = Schema.decodeEffect(Schema.fromJsonString(AuthStatus));
const encodeSettings = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const CLOUD_PROVIDERS = new Set(["bedrock", "vertex", "foundry", "anthropicAws", "gateway"]);
const Account = Schema.Struct({
  tokenSource: Schema.optionalKey(Schema.String),
  apiKeySource: Schema.optionalKey(Schema.String),
  apiProvider: Schema.optionalKey(Schema.String),
});
const decodeAccount = Schema.decodeUnknownEffect(Account);
const API_KEY_SOURCES = new Set(["ANTHROPIC_API_KEY", "apiKeyHelper", "/login managed key"]);
const API_TOKEN_SOURCES = new Set([
  "apiKey",
  "api_key",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
]);

export class ClaudeExecutionAuth extends Context.Service<
  ClaudeExecutionAuth,
  {
    readonly check: (
      input: ClaudeExecutionAuthInput,
    ) => Effect.Effect<ClaudeExecutionAuthRoute, ClaudeExecutionAuthError>;
    readonly checkRuntime: (
      route: ClaudeExecutionAuthRoute,
      readAccount: () => Promise<unknown>,
    ) => Effect.Effect<void, ClaudeExecutionAuthError>;
  }
>()("t3/provider/ClaudeExecutionAuth") {}

export const make = Effect.fn("ClaudeExecutionAuth.make")(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const { restrictPrivatePath, writePrivateFile } = yield* makePrivateFiles();

  const check = Effect.fn("ClaudeExecutionAuth.check")(
    function* (input: ClaudeExecutionAuthInput) {
      // The adapter supplies the resolved binary; never inspect another CLI or infer billing from env.
      const binaryPath = input.pathToClaudeCodeExecutable;
      if (binaryPath === undefined)
        return yield* new ClaudeExecutionAuthError({ reason: "unknown" });
      let settingsPath = typeof input.settings === "string" ? input.settings : undefined;
      if (typeof input.settings === "object") {
        const directory = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-claude-auth-" });
        yield* restrictPrivatePath(directory, "directory");
        settingsPath = path.join(directory, "settings.json");
        const serialized = yield* encodeSettings(input.settings);
        yield* writePrivateFile(settingsPath, new TextEncoder().encode(serialized));
      }
      const settingSources =
        input.settingSources?.join(",") ?? input.extraArgs?.["setting-sources"];
      const args = [
        "auth",
        "status",
        ...(settingsPath === undefined ? [] : ["--settings", settingsPath]),
        ...(typeof settingSources === "string" ? ["--setting-sources", settingSources] : []),
      ];
      const script = /\.(?:js|cjs|mjs)$/.test(binaryPath);
      const command = yield* resolveSpawnCommand(
        script ? (input.executable ?? "node") : binaryPath,
        [...(input.executableArgs ?? []), ...(script ? [binaryPath] : []), ...args],
        { ...(input.env === undefined ? {} : { env: input.env }), extendEnv: false },
      );
      const result = yield* spawnAndCollect(
        binaryPath,
        ChildProcess.make(command.command, command.args, {
          ...(input.env === undefined ? {} : { env: input.env }),
          extendEnv: false,
          ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
          shell: command.shell,
          stdin: "ignore",
        }),
        { maxStdoutBytes: 16 * 1024 },
      ).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner));
      const status = yield* decodeAuthStatus(result.stdout);
      if (!status.loggedIn || status.authMethod === "none") {
        return yield* new ClaudeExecutionAuthError({ reason: "unauthenticated" });
      }
      if (status.authMethod === "claude.ai" || status.authMethod === "oauth_token") {
        return yield* new ClaudeExecutionAuthError({ reason: "subscription" });
      }
      if (
        result.code !== 0 ||
        !(
          status.authMethod === "api_key" ||
          status.authMethod === "api_key_helper" ||
          (status.authMethod === "third_party" && CLOUD_PROVIDERS.has(status.apiProvider ?? ""))
        )
      ) {
        return yield* new ClaudeExecutionAuthError({ reason: "unknown" });
      }
      return status.authMethod === "third_party" ? ("cloud" as const) : ("api" as const);
    },
    Effect.scoped,
    Effect.timeout("20 seconds"),
    Effect.mapError((error) =>
      isClaudeExecutionAuthError(error)
        ? error
        : new ClaudeExecutionAuthError({ reason: "unknown" }),
    ),
  );

  const checkRuntime = Effect.fn("ClaudeExecutionAuth.checkRuntime")(
    function* (route: ClaudeExecutionAuthRoute, readAccount: () => Promise<unknown>) {
      const account = yield* Effect.tryPromise({
        try: readAccount,
        catch: () => new ClaudeExecutionAuthError({ reason: "unknown" }),
      }).pipe(Effect.flatMap(decodeAccount));
      // AccountInfo does not guarantee a backend field. A freshly verified cloud route is
      // authoritative; API-key source "none" also represents supported cloud authentication.
      if (
        route === "cloud" &&
        (account.apiProvider === undefined || CLOUD_PROVIDERS.has(account.apiProvider))
      )
        return;
      // An OAuth token takes precedence over a coexisting API key on the first-party route.
      if (/oauth|claude\.ai/i.test(account.tokenSource ?? "")) {
        return yield* new ClaudeExecutionAuthError({ reason: "subscription" });
      }
      if (route === "cloud" || CLOUD_PROVIDERS.has(account.apiProvider ?? "")) {
        return yield* new ClaudeExecutionAuthError({ reason: "unknown" });
      }
      if (
        API_KEY_SOURCES.has(account.apiKeySource ?? "") ||
        API_TOKEN_SOURCES.has(account.tokenSource ?? "")
      )
        return;
      return yield* new ClaudeExecutionAuthError({ reason: "unknown" });
    },
    Effect.timeout("20 seconds"),
    Effect.mapError((error) =>
      isClaudeExecutionAuthError(error)
        ? error
        : new ClaudeExecutionAuthError({ reason: "unknown" }),
    ),
  );

  return ClaudeExecutionAuth.of({ check, checkRuntime });
});

export const layer = Layer.effect(ClaudeExecutionAuth, make());
