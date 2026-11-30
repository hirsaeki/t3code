import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as ClaudeExecutionAuth from "./ClaudeExecutionAuth.ts";

const apiStatus = { loggedIn: true, authMethod: "api_key" };

const authFixture = Effect.fn("ClaudeExecutionAuth.test.fixture")(function* (
  replies: ReadonlyArray<unknown>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  let request = 0;
  const observations: Array<{
    readonly cwd: string | undefined;
    readonly env: ChildProcess.CommandOptions["env"];
    readonly settings: string | undefined;
  }> = [];
  const spawner = ChildProcessSpawner.make((command) =>
    Effect.gen(function* () {
      assert.isTrue(ChildProcess.isStandardCommand(command));
      if (!ChildProcess.isStandardCommand(command)) return yield* Effect.die("unexpected pipeline");
      assert.deepEqual(command.args.slice(0, 2), ["auth", "status"]);
      assert.equal(command.options.extendEnv, false);
      const settingsIndex = command.args.indexOf("--settings");
      const settingsPath = settingsIndex < 0 ? undefined : String(command.args[settingsIndex + 1]);
      observations.push({
        cwd: command.options.cwd,
        env: command.options.env,
        settings:
          settingsPath === undefined ? undefined : yield* fileSystem.readFileString(settingsPath),
      });
      assert.isFalse(command.args.join(" ").includes("synthetic-private-value"));
      const reply = replies[Math.min(request++, replies.length - 1)];
      return ChildProcessSpawner.makeHandle({
        pid: ChildProcessSpawner.ProcessId(1),
        exitCode: Effect.succeed(ChildProcessSpawner.ExitCode(0)),
        isRunning: Effect.succeed(false),
        kill: () => Effect.void,
        unref: Effect.succeed(Effect.void),
        stdin: Sink.drain,
        stdout: Stream.encodeText(
          Stream.make(typeof reply === "string" ? reply : (JSON.stringify(reply) ?? "")),
        ),
        stderr: Stream.empty,
        all: Stream.empty,
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
      });
    }),
  );
  const auth = yield* ClaudeExecutionAuth.make().pipe(
    Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
  );
  return { auth, observations };
});

it.layer(NodeServices.layer)("ClaudeExecutionAuth", (it) => {
  it.effect.each([
    { name: "API", reply: apiStatus, allowed: true },
    { name: "API helper", reply: { loggedIn: true, authMethod: "api_key_helper" }, allowed: true },
    {
      name: "cloud",
      reply: { loggedIn: true, authMethod: "third_party", apiProvider: "bedrock" },
      allowed: true,
    },
    {
      name: "cached OAuth with an ambient API key",
      reply: { loggedIn: true, authMethod: "claude.ai" },
      allowed: false,
    },
    { name: "setup token", reply: { loggedIn: true, authMethod: "oauth_token" }, allowed: false },
    { name: "signed out", reply: { loggedIn: false, authMethod: "none" }, allowed: false },
    {
      name: "unknown cloud route",
      reply: { loggedIn: true, authMethod: "third_party", apiProvider: "unknown" },
      allowed: false,
    },
    { name: "unknown status", reply: { loggedIn: true }, allowed: false },
    { name: "malformed output", reply: "not JSON", allowed: false },
  ])("verifies the effective native auth route: $name", ({ reply, allowed }) =>
    Effect.gen(function* () {
      const { auth } = yield* authFixture([reply]);
      const result = yield* auth
        .check({
          pathToClaudeCodeExecutable: "/synthetic/claude",
          env: { ANTHROPIC_API_KEY: "synthetic-private-value" },
        })
        .pipe(Effect.result);
      assert.equal(result._tag === "Success", allowed);
      if (result._tag === "Failure") {
        assert.equal(result.failure._tag, "ClaudeExecutionAuthError");
        assert.notInclude(result.failure.message, "synthetic-private-value");
      }
    }).pipe(Effect.provideService(HostProcess.Platform, "linux")),
  );

  it.effect(
    "rechecks changed auth and preserves the destination environment and private settings",
    () =>
      Effect.gen(function* () {
        const { auth, observations } = yield* authFixture([
          apiStatus,
          { loggedIn: true, authMethod: "claude.ai" },
        ]);
        const settings = { env: { ANTHROPIC_API_KEY: "synthetic-private-value" } };
        const env = { CLAUDE_CONFIG_DIR: "/instance/account", PATH: "/instance/bin" };
        const input = {
          pathToClaudeCodeExecutable: "/instance/claude",
          cwd: "/instance/worktree",
          env,
          settings,
        };
        yield* auth.check(input);
        const denied = yield* auth.check(input).pipe(Effect.flip);
        assert.equal(denied.reason, "subscription");
        assert.equal(observations.length, 2);
        for (const observed of observations) {
          assert.equal(observed.cwd, input.cwd);
          assert.deepEqual(observed.env, env);
          assert.deepEqual(JSON.parse(observed.settings!), settings);
        }
      }).pipe(Effect.provideService(HostProcess.Platform, "linux")),
  );

  it.effect.each([
    { account: { apiKeySource: "ANTHROPIC_API_KEY" }, allowed: true },
    { account: { apiKeySource: "/login managed key" }, allowed: true },
    { account: { apiKeySource: "none", apiProvider: "vertex" }, allowed: false },
    { account: { apiKeySource: "none", tokenSource: "ANTHROPIC_AUTH_TOKEN" }, allowed: true },
    { account: { apiKeySource: "none", tokenSource: "oauth" }, allowed: false },
    { account: { apiKeySource: "ANTHROPIC_API_KEY", tokenSource: "oauth" }, allowed: false },
    { account: { apiKeySource: "none" }, allowed: false },
    { account: {}, allowed: false },
  ])("checks the actual SDK runtime account: $account", ({ account, allowed }) =>
    Effect.gen(function* () {
      const { auth } = yield* authFixture([apiStatus]);
      const result = yield* auth
        .checkRuntime("api", () => Promise.resolve(account))
        .pipe(Effect.result);
      assert.equal(result._tag === "Success", allowed);
    }),
  );

  it.effect.each([
    { account: { apiKeySource: "none" }, allowed: true },
    { account: {}, allowed: true },
    { account: { apiProvider: "vertex" }, allowed: true },
    { account: { apiProvider: "firstParty", tokenSource: "oauth" }, allowed: false },
    { account: { apiProvider: "firstParty", apiKeySource: "ANTHROPIC_API_KEY" }, allowed: false },
  ])(
    "preserves a verified cloud route without requiring undocumented account fields: $account",
    ({ account, allowed }) =>
      Effect.gen(function* () {
        const { auth } = yield* authFixture([
          { loggedIn: true, authMethod: "third_party", apiProvider: "vertex" },
        ]);
        const route = yield* auth.check({
          pathToClaudeCodeExecutable: "/synthetic/claude",
          env: {},
        });
        assert.equal(route, "cloud");
        const result = yield* auth
          .checkRuntime(route, () => Promise.resolve(account))
          .pipe(Effect.result);
        assert.equal(result._tag === "Success", allowed);
      }).pipe(Effect.provideService(HostProcess.Platform, "linux")),
  );
});
