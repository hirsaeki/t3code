# Usage data and diagnostics

Product analytics are **off by default in this fork**, with no default collector or project key.
While disabled, the analytics service creates no installation identity, event queue, or flush timer.
To opt in, set `T3CODE_TELEMETRY_ENABLED=true`, `T3CODE_POSTHOG_HOST` to the collector you choose,
and `T3CODE_POSTHOG_KEY` to its project key before starting the server. All three are required.
The collector must accept PostHog-compatible `/batch/` requests. Opting in does not enable relay
tracing, mobile crash reports, activity publication, or your own OTLP exports.

Opted-in events use a **pseudonymous** hashed random installation identifier. To associate
installations, events can also include a hashed T3 Connect account identifier and hashed client
device identifiers. These persistent identifiers can link activity; hashing does not make it
anonymous. Your selected collector controls any downstream forwarding and retention. Events include the provider, model, reasoning effort,
permission mode, turn and request results, duration, release channel, and token counts when
available. Child-agent token counts are reported separately from the main agent's. Models from a
provider's catalog are reported by name, even when a custom endpoint serves them. Any other
model, such as a local or fine-tuned one, is reported only as a custom model of that provider.

Product events do not include prompts, responses, file contents, authentication tokens, conversation IDs,
raw provider events, child-agent output, or identifiers from your provider accounts. The one exception is [agent feedback](#agent-feedback),
which is off unless you turn it on.

## Controls and destinations

| Path                                 | Default and control                                                                                                                                                            | Destination and retained data                                                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product analytics                    | Off; the three variables above opt in. `T3CODE_TELEMETRY_ENABLED=false` disables it.                                                                                           | Chosen collector; product fields listed above. The queue stays in memory, with bounded retries. The installation ID file is created only after opt-in.                                  |
| Server and desktop relay diagnostics | Off; `T3CODE_RELAY_TELEMETRY_ENABLED=true` separately opts in. The product opt-out and managed policy remain additional vetoes.                                                | Configured relay trace collector; connection metadata. Collector retention is outside this fork's control.                                                                              |
| Hosted web relay diagnostics         | Off unless the build sets `VITE_RELAY_TELEMETRY_ENABLED=true` and configures a collector. There is no runtime hosted-web toggle. A connected server's denial takes precedence. | Collector configured by the hosted app operator. A server cannot configure an unrelated hosted app's build.                                                                             |
| Mobile crash reports                 | Off until explicitly enabled in mobile Diagnostics; a custom build must also enable its crash collector.                                                                       | Configured relay's Observe endpoint. The pinned native SDK can still keep diagnostic data and an install ID locally while upload is off; see below.                                     |
| Mobile connection traces             | Off until **Send connection traces** is enabled on that phone.                                                                                                                 | Mobile build's configured trace collector; session and connection metadata. Separate from crash reports and server controls.                                                            |
| Agent activity                       | Off; **Publish agent activity** on each host.                                                                                                                                  | T3 Connect relay; titles, model names and activity identifiers needed by notifications.                                                                                                 |
| Agent feedback                       | Off; **Agent feedback** in Labs. Sending also requires product analytics and its collector.                                                                                    | The selected analytics collector. Reports are saved in the local `agent_feedback` database table; turning off sending does not erase saved reports. No automatic expiry is implemented. |
| OTLP traces, metrics and logs        | Off until endpoints are configured. `T3CODE_OTEL_SDK_DISABLED=true` overrides all configured exports.                                                                          | Your receiver, including its configured resource attributes such as hostname. Its retention policy is yours.                                                                            |
| Local traces and provider event logs | Local diagnostics remain enabled independently of external export. Provider logs contain summaries by default.                                                                 | Host's logs directory. Provider event retention and detailed logging are described below.                                                                                               |

### Local-only diagnostic configuration

Set these variables on the server, then restart it:

```sh
export T3CODE_TELEMETRY_ENABLED=false
export T3CODE_RELAY_TELEMETRY_ENABLED=false
export T3CODE_OTEL_SDK_DISABLED=true
export T3CODE_PROVIDER_LOG_DETAILS=false
```

On Windows, set the same variables in the server's environment (for example,
`$env:T3CODE_TELEMETRY_ENABLED = 'false'` in PowerShell).

Keep **Agent feedback** and **Publish agent activity** off. On each phone, keep both diagnostic
switches off. Use the web app served by your own server when you need its controls to govern the
browser. An independently hosted app has its own operator and build settings.

This configuration keeps diagnostic exports off; it does not disable model requests, provider
sign-in, downloads, update checks, or a T3 Connect connection you choose to use. OTLP endpoint
**Test** is an explicit network check, not an analytics event. Local traces, session data, terminal
logs, and previously saved feedback remain on the host.

### Existing and historical data

Turning analytics off does not delete its existing `anonymous-id` file or remove events already
received by a collector. With the server stopped, deleting that file resets this installation's
future pseudonymous ID; it does not delete or unlink previous records held by a recipient.
Older upstream builds used provider-sign-in-derived identity. This fork no longer reads provider
credentials for identity, and cannot erase or verify retention of data held by upstream T3 Code,
PostHog, Axiom, or another collector. Ask the relevant operator about historical retention or deletion.

## Agent feedback

Agent feedback sends reports about T3 Code to your configured analytics collector: a T3 tool or
`t3` command that did not do what agents expected, a confusing instruction, or a missing capability.
Choose a mode in **Agent feedback** in **Settings > Labs**:

- **Off**, the default: agents do not see the feedback tools, and `t3 feedback` stops with a
  message pointing to Labs.
- **When I ask**: agents send a report only when you ask them to, about anything in T3 Code.
- **Automatic**: agents also report T3 Code problems they hit on their own, such as a T3 tool that
  failed and made them find another way. These go out without asking you, so they carry only the
  kind of problem and the tool or command it concerns, with no agent-written text, outline, or
  conversation. `t3 feedback --kind bug --subject "t3 thread send" --expected "…" --actual "…"`
  sends one the same way, so it works only in this mode.

When you ask your agent for a report, in either mode, T3 Code shows it in the thread as a card
with exactly what would leave your machine, and sends it only if you press **Send**. The agent
carries on without waiting and never learns your answer. The card stays open until you answer it,
even after the turn ends or the server restarts; **Don't send** sends nothing, and the agent is
told not to send it another way. Only someone who can run agents on that machine can answer the
card; people on a guest link cannot.

Each report has the kind of problem, the T3 tool or command it concerns (or `general`), and, when
you send it from a card, up to 300 characters each of expected behavior, actual behavior, and
workaround, written by the agent, which is told not to quote your messages or code. The agent also says how many recent turns the
problem spans. A report you approved carries an outline of those turns, and of at least the last 5,
from when the agent asked: who spoke, how long each message was, and which tools ran, whether they
worked, and how long they took. The outline has no text. Tools from your other MCP servers appear
only as `mcp`. Turn on **Include the conversation** in the card to attach the text of your
messages and the agent's replies in the turns the problem spans, up to 1,000 characters per
message and 16 KB in all, oldest text dropped first; the card shows that text before you send it.
To change a report, such as the turns it covers, ask the agent in the chat: it shows a new card,
and you can decline the old one. Tool inputs and outputs, files, and attachments are never sent. An agent can
show you at most 3 report cards and send 3 reports on its own per turn, and `t3 feedback` can
send at most 10 an hour.

Before anything is saved, T3 Code removes file paths (when text mentions one, the rest of that line
goes with it), your user name, machine name, project title, branch, and git remote, and anything
that looks like a key, token, email address, or URL with a password. It cannot recognise your code
or a name written in a sentence, so only include the conversation when it holds nothing you would
not send. Reports from agents also name the provider and the model. No thread IDs or project IDs
are sent, and each report goes out under its own random ID, so reports cannot be tied to your
installation through an explicit install ID. A recipient may still observe network metadata.

Reports are saved on your machine first, and a declined one is not saved at all; its card keeps
only what you would have sent without the conversation. When product usage
data is turned off, saved reports stay there and are not sent. `t3 feedback list` shows recent
reports, the thread each came from, and a line for each outline; `t3 feedback list --json` shows
exactly what each one holds.

## Relay connection diagnostics

When separately enabled, relay connection traces go to the configured collector to diagnose
T3 Connect connectivity. Upstream builds use Axiom. These are separate from product events. Traces carry connection timings, request paths, environment and
thread identifiers, and error types. They omit machine addresses, query strings, log lines,
error messages, and stack frames.

Set `T3CODE_RELAY_TELEMETRY_ENABLED=true` to opt in to server and desktop relay traces when a
collector is configured. Product analytics opt-in alone does not enable them. To disable both
product events and relay tracing, set `T3CODE_TELEMETRY_ENABLED=false`; to disable only relay
traces, set `T3CODE_RELAY_TELEMETRY_ENABLED=false`. Relay tracing also stops
when `T3CODE_OTEL_SDK_DISABLED` or `OTEL_SDK_DISABLED` turns OpenTelemetry export off.

An administrator can turn product events and relay tracing off in the server and desktop app with
a [managed policy](./managed-policy.md#other-capabilities). This does not control traces sent by
the hosted web app or mobile clients.

The desktop app reads these telemetry variables and the analytics collector settings from your shell profile (for example `~/.zshrc`) on macOS and
Linux, so export it there and restart the app. On Windows, set it as a user environment variable.

A browser opened from a T3 Code server sends relay traces only while connected and allowed by that
server's policy. A hosted web build also needs `VITE_RELAY_TELEMETRY_ENABLED=true` to enable its
configured trace collector; it has no runtime tracing toggle.

## Mobile app diagnostics

After you enable **Send crash reports**, a suitably configured iOS or Android build can send the error
message, the stack trace, the app version, and the device model and OS version. Each launch also
sends startup timings, and every report carries a random ID for the install. Reports go through
the T3 Connect relay to Axiom. They do not include your threads, prompts, or connection details,
but an error message can quote a value the app was handling.

Both mobile diagnostic preferences default off. To stop crash uploads, turn off **Send crash reports**
in **Settings > About T3 Code > Diagnostics**.

Fork builds leave the native crash collector unconfigured unless the builder sets
`T3CODE_MOBILE_DIAGNOSTICS_ENABLED=true` and a relay URL. This requires a native rebuild, not a JS
update. Without it, the native endpoint is an inert `.invalid` address and the upload switch is
unavailable. The pinned Observe SDK predates its [collection consent API](https://docs.expo.dev/eas/observe/configuration/#ask-for-user-consent):
its upload switch does not stop local collection or erase native data. In builds that deliberately
enable a collector, the native layer can dispatch before JS reads the saved preference. The JS
layer starts with upload disabled and then honors only an explicit saved opt-in. Use a build
without the native collector when this startup boundary is unacceptable. Local SDK data has no
app-managed retention limit; uninstalling the app removes its local application data.

The mobile app also sends relay connection traces when its build has tracing configured. These
carry an identifier for the current app session. To stop them, turn off **Send connection traces**
in **Settings > About T3 Code > Diagnostics**, or on the T3 Connect setup sheet shown after you
sign in. This is separate from crash reports. Server environment variables and managed policy do
not disable mobile tracing.

## Agent activity for mobile notifications

When **Publish agent activity** is enabled on a host, it sends project and thread titles, model
names, activity status, and environment and thread identifiers to the T3 Connect relay for
[mobile notifications and live activities](./mobile-notifications.md). This is separate from
product events and relay diagnostics. The telemetry opt-out does not disable it.

To stop publishing, turn off **Publish agent activity** under **Settings > Sharing & access** on
the host. Turning off notifications on a phone controls that phone's alerts, not the host's
publishing setting.

## Export diagnostics to your own receiver

To send traces, metrics, or logs to an OpenTelemetry receiver, open
**Settings > Maintenance > Diagnostics**, select an environment, and enter each signal's OTLP HTTP
endpoint under **OpenTelemetry export** (for example `http://localhost:4318/v1/traces`). Save, then
restart that environment's server. The receiver must be reachable from the server's machine.
**Test** sends an empty export from the server to check an endpoint before or after you save it;
saved endpoints are checked when the section opens. Checks send authentication headers only to
the signal's currently running endpoint and do not follow redirects. To check a new endpoint
that requires authentication, save it and restart the server first.

`T3CODE_OTLP_*_URL` and standard `OTEL_EXPORTER_OTLP_*` environment variables override the saved
settings. An overridden signal shows **Set by environment** and names the variable that set it, and its
**Test** checks the running endpoint instead of the field. For endpoints saved here or set with `T3CODE_OTLP_*_URL`, set `T3CODE_OTLP_HEADERS` for
receivers that need authentication and `T3CODE_OTLP_PROTOCOL=http/protobuf` for receivers that do
not accept JSON. An endpoint set with `OTEL_EXPORTER_OTLP_*` takes its headers and protocol from
`OTEL_EXPORTER_OTLP_HEADERS` and `OTEL_EXPORTER_OTLP_PROTOCOL` instead.

## Provider event logs

Provider event files keep bounded lifecycle summaries by default: provider, event kind, direction,
status, IDs, error codes and counts. They omit message bodies, tool arguments and arbitrary raw
payloads. All providers use the same logging boundary; logging does not change the events delivered
to the application.

For a diagnostic session, set `T3CODE_PROVIDER_LOG_DETAILS=true` before starting the server.
Detailed records remain bounded and redact credential-bearing fields, prompts, text, command
arguments, URLs, paths and recognizable token formats. Unknown secret formats in unusual fields
cannot be identified reliably; inspect any log before sharing it. Return the setting to `false`
and restart after the session. Existing files are not retroactively redacted.

Files live under the host's `userdata/logs/provider` directory (or the equivalent configured data
directory). They rotate at 10 MiB with 10 rotation slots per thread. Cleanup runs on startup and
periodically while writing, removes idle files older than 14 days, and removes the oldest idle
files when their combined size exceeds 512 MiB. Active files are excluded from cleanup. Stop the
server before manually deleting these logs.

Provider event files are not automatically forwarded by OTLP. Write and serialization failures
can appear in server diagnostics, but include only a failure category and local file location,
never the native event or serialization cause. Your configured OTLP receiver may receive those
server diagnostics. Disabling external export leaves local log retention in place.
