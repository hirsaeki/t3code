// Deterministic checks against the shipped functions, without downloading a release
// or waiting in real time. Node's built-ins also run in the Windows CI lane.
import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeChildProcess from "node:child_process";
import * as NodeVM from "node:vm";

// oxlint-disable-next-line t3code/no-global-process-runtime -- This dependency-free installer check runs before an Effect runtime is available in Windows CI.
const platform = process.platform;
const now = Date.parse("2026-11-28T00:00:00Z");
const future = new Date(now + 12_000).toUTCString();
const later = new Date(now + 120_000).toUTCString();
const launcher = NodeFS.readFileSync(new URL("./npm-launcher/t3.mjs", import.meta.url), "utf8");
const jsFunctions = launcher.slice(
  launcher.indexOf("const isTransient ="),
  launcher.indexOf("async function download("),
);
for (const status of [429, 503]) {
  for (const [header, expected] of [
    ["8", 8_000],
    [" \t8", 8_000],
    ["8\t ", 8_000],
    [future, 12_000],
    [` \t${future}\t `, 12_000],
    ["0", 0],
    ["bad", 500],
    [undefined, 500],
  ]) {
    const waits = [];
    let calls = 0;
    let cancelled = 0;
    const context = NodeVM.createContext({
      version: "fixture",
      Date: class extends Date {
        static now() {
          return now;
        }
      },
      fetch: async () => {
        calls++;
        return {
          status: calls === 1 ? status : 200,
          ok: calls !== 1,
          headers: { get: () => header },
          body: {
            cancel: async () => {
              cancelled++;
            },
          },
        };
      },
      setTimeout: (resolve, delay) => {
        waits.push(delay);
        resolve();
      },
    });
    NodeVM.runInContext(`${jsFunctions}\nglobalThis.run = get;`, context);
    await context.run("https://fixture.invalid/release");
    NodeAssert.equal(calls, 2);
    NodeAssert.equal(cancelled, 1);
    NodeAssert.deepEqual(waits, [expected]);
  }
  for (const header of [
    "31",
    " \t31\t ",
    "999999999999999999999999999999",
    later,
    ` \t${later}\t `,
  ]) {
    let calls = 0;
    let cancelled = 0;
    const context = NodeVM.createContext({
      version: "fixture",
      Date: class extends Date {
        static now() {
          return now;
        }
      },
      fetch: async () => {
        calls++;
        return {
          status,
          ok: false,
          headers: { get: () => header },
          body: {
            cancel: async () => {
              cancelled++;
            },
          },
        };
      },
      setTimeout: () => {
        throw new Error("must not retry before Retry-After");
      },
    });
    NodeVM.runInContext(`${jsFunctions}\nglobalThis.run = get;`, context);
    await NodeAssert.rejects(
      context.run("https://fixture.invalid/release"),
      /Retry no earlier than/,
    );
    NodeAssert.equal(calls, 1);
    NodeAssert.equal(cancelled, 1);
  }
}
{
  const waits = [];
  let calls = 0;
  const context = NodeVM.createContext({
    version: "fixture",
    fetch: async () => {
      calls++;
      return {
        status: 503,
        ok: false,
        headers: { get: () => "bad" },
        body: { cancel: async () => {} },
      };
    },
    setTimeout: (resolve, delay) => {
      waits.push(delay);
      resolve();
    },
  });
  NodeVM.runInContext(`${jsFunctions}\nglobalThis.run = get;`, context);
  await NodeAssert.rejects(context.run("https://fixture.invalid/release"), /HTTP 503/);
  NodeAssert.equal(calls, 4);
  NodeAssert.deepEqual(waits, [500, 1_000, 2_000]);
}

const temporary = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "installer-retry-"));
try {
  if (platform !== "win32") {
    const source = NodeFS.readFileSync(new URL("./install.sh", import.meta.url), "utf8");
    const functions = source.slice(
      source.indexOf("# Read only the final response"),
      source.indexOf("\nmb() {"),
    );
    const headerFile = NodePath.join(temporary, "headers");
    for (const status of [429, 503]) {
      for (const [header, expected] of [
        ["8", "8"],
        [" \t8", "8"],
        ["8\t ", "8"],
        [future, "12"],
        [` \t${future}\t `, "12"],
        ["bad", "1"],
        ["", "1"],
        ["0", "0"],
      ]) {
        NodeFS.writeFileSync(
          headerFile,
          `HTTP/1.1 302 Redirect\r\nRetry-After: 999\r\n\r\nHTTP/1.1 ${status} Retry\r\n${header ? `Retry-After: ${header}\r\n` : ""}\r\n`,
        );
        const result = NodeChildProcess.spawnSync("sh", ["-s", "--", headerFile], {
          encoding: "utf8",
          input: `${functions}\nsleep() { printf '%s' "$1"; }\ndate() { if [ "$*" = '-u +%s' ]; then printf '${now / 1_000}'; else command date "$@"; fi; }\nbackoff ${status} 1 "$1"\n`,
        });
        NodeAssert.equal(result.status, 0, result.stderr);
        NodeAssert.equal(result.stdout, expected);
      }
      for (const header of [
        "31",
        " \t31\t ",
        "999999999999999999999999999999",
        later,
        ` \t${later}\t `,
      ]) {
        NodeFS.writeFileSync(headerFile, `HTTP/1.1 ${status} Retry\r\nRetry-After: ${header}\r\n`);
        const result = NodeChildProcess.spawnSync("sh", ["-s", "--", headerFile], {
          encoding: "utf8",
          input: `${functions}\nsleep() { printf 'EARLY RETRY'; }\ndate() { if [ "$*" = '-u +%s' ]; then printf '${now / 1_000}'; else command date "$@"; fi; }\nbackoff ${status} 1 "$1"\n`,
        });
        NodeAssert.equal(result.status, 1);
        NodeAssert.equal(result.stdout, "");
        NodeAssert.match(result.stderr, /retry no earlier than/);
      }
    }
    // Exercise the actual fetch wrapper with either downloader on PATH.
    for (const downloader of ["curl", "wget"]) {
      const bin = NodePath.join(temporary, downloader);
      NodeFS.mkdirSync(bin);
      for (const tool of ["awk", "sed", "rm"]) {
        const executable = NodeChildProcess.spawnSync("sh", ["-c", 'command -v "$1"', "sh", tool], {
          encoding: "utf8",
        }).stdout.trim();
        NodeFS.symlinkSync(executable, NodePath.join(bin, tool));
      }
      const fixture =
        downloader === "curl"
          ? 'while [ "$#" -gt 0 ]; do case "$1" in -D) shift; headers="$1" ;; esac; shift; done\nprintf "HTTP/1.1 429 Retry\\r\\nRetry-After: 120\\r\\n" > "$headers"\nprintf 429\n'
          : 'printf "  HTTP/1.1 503 Retry\\r\\n  Retry-After: 120\\r\\n" >&2\nexit 8\n';
      NodeFS.writeFileSync(
        NodePath.join(bin, downloader),
        `#!/bin/sh\nprintf x >> "$RETRY_FIXTURE_CALLS"\n${fixture}`,
        { mode: 0o755 },
      );
      const calls = NodePath.join(temporary, `${downloader}-calls`);
      const result = NodeChildProcess.spawnSync("/bin/sh", ["-s"], {
        encoding: "utf8",
        env: { ...process.env, PATH: bin, RETRY_FIXTURE_CALLS: calls },
        input: `${functions}\nsleep() { printf 'EARLY RETRY'; }\nfetch https://fixture.invalid/release '${temporary}/download'\n`,
      });
      NodeAssert.equal(result.status, 1);
      NodeAssert.equal(NodeFS.readFileSync(calls, "utf8"), "x");
      NodeAssert.equal(result.stdout, "");
      NodeAssert.match(result.stderr, /retry no earlier than/);
    }
  }

  const powershell = NodeChildProcess.spawnSync(
    "pwsh",
    ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.Major"],
    { encoding: "utf8" },
  );
  if (!powershell.error && powershell.status === 0) {
    const test = NodePath.join(temporary, "retry.ps1");
    NodeFS.writeFileSync(
      test,
      `
$ErrorActionPreference = 'Stop'
$tokens = $null; $errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($env:RETRY_INSTALLER_PATH, [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw ($errors | Out-String) }
foreach ($name in @('Get-RetryAfter', 'Wait-Retry', 'Invoke-Retrying')) {
  $definition = $ast.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name }, $true)
  . ([scriptblock]::Create($definition.Extent.Text))
}
$script:waits = @()
function Start-Sleep([double] $Seconds) { $script:waits += $Seconds }
$fixed = [DateTimeOffset]::Parse('2026-11-28T00:00:00Z')
foreach ($status in @(429, 503)) {
  foreach ($case in @(@('8',8), @(' \t8',8), @('8\t ',8), @('${future}',12), @(' \t${future}\t ',12), @('bad',1), @('',1), @('0',0))) {
    $script:waits = @()
    if (-not (Wait-Retry $status 1 $case[0] $fixed)) { throw 'retry unexpectedly refused' }
    if ($script:waits.Count -ne 1 -or $script:waits[0] -ne $case[1]) { throw "wrong wait for $($case[0])" }
  }
  foreach ($header in @('31', ' \t31\t ', '999999999999999999999999999999', '${later}', ' \t${later}\t ')) {
    $script:waits = @(); $rejected = $false
    try { Wait-Retry $status 1 $header $fixed | Out-Null } catch { $rejected = $_.Exception.Message -match 'retry no earlier than' }
    if (-not $rejected -or $script:waits.Count) { throw 'premature retry' }
  }
  if (Wait-Retry $status 4 '' $fixed) { throw 'unbounded attempts' }
}
$response = New-Object System.Net.Http.HttpResponseMessage
$response.Headers.TryAddWithoutValidation('Retry-After', '12') | Out-Null
if ((Get-RetryAfter $response) -ne '12') { throw 'HttpClient headers lost' }
$headers = New-Object System.Net.WebHeaderCollection
$headers.Add('Retry-After', '8')
if ((Get-RetryAfter ([pscustomobject]@{ Headers=$headers })) -ne '8') { throw 'WebRequest headers lost' }
$response.Dispose()
Write-Output 'PowerShell Retry-After checks passed'
`,
    );
    const result = NodeChildProcess.spawnSync("pwsh", ["-NoProfile", "-File", test], {
      encoding: "utf8",
      env: {
        ...process.env,
        RETRY_INSTALLER_PATH: NodePath.resolve(import.meta.dirname, "install.ps1"),
      },
    });
    NodeAssert.equal(result.status, 0, result.stdout + result.stderr);
    process.stdout.write(result.stdout);
  } else {
    if (platform === "win32")
      throw new Error("PowerShell is required for Windows installer verification");
    console.log("PowerShell unavailable; its checks run in Windows CI.");
  }
} finally {
  NodeFS.rmSync(temporary, { recursive: true, force: true });
}
console.log("Installer Retry-After checks passed (no real requests or waits).");
