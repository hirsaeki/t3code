# Usage and limits

Open **Usage** from the sidebar or the command palette, or press `mod+u` on web and
desktop when the terminal is not focused. Press it again to close Usage. Customize **Usage: Toggle** in
**Settings → Keybindings**.

On mobile, choose **Usage** in the workspace navigation.

## Choose usage sources

External history scans and account-wide usage are off until you enable them for a provider
instance. On web or desktop, open **Settings → Providers**, choose the environment and instance,
then use **External usage history** or **Account-wide usage**. The instance must also be enabled.
These permissions are independent: local transcript scans do not authorize account requests,
and account requests do not authorize scanning other local histories.

**External usage history** reads the selected instance's configured native history. **Account-wide
usage** allows supported account quota requests, which can include work from other machines. Provider health and sign-in checks remain separate. Configure these permissions
through web or desktop for each environment; mobile uses the same server policy.

Turn either permission off to disable collection and clear its derived usage cache on that
environment. Disabling or removing the instance also clears its account usage. Original agent
transcripts and T3 conversations are preserved. When two selected instances share one history or
account, its cache remains available to the instance that still has permission. Connect to a remote
environment to change its permissions and clear its cache there.

Hubs and HTTP quota sources have their own switch under **Settings → Providers → Usage providers**.
Adding a source authorizes its described read requests; switching it off or removing it clears its
current readings. Previously configured sources and instances start with usage permissions off
after this update, and their unconsented derived caches are removed. Select the sources you want
to collect again. Usage permissions do not import conversations; onboarding imports remain a
separate selection.

## Understand your usage

**Usage** combines Codex, Claude Code, Grok Build, OpenCode, Antigravity, Pi, and Muse Code history
from the sources and environments you select. It shows token use, cache savings, model breakdowns, and estimated API-equivalent
cost, split by token type and by speed. These estimates are not your subscription bill.
**Premium** is what Fast and Ultrafast requests cost above standard rates. Cost that cannot be
split, such as a provider-reported cost for a model without public rates, shows as **Other**.
Select a model under **Breakdown** to see its trend, cache hit rate, and cost per million tokens.

Totals depend on the history available on each server. Grok turns without a saved completed-turn
record are missing from the totals.
Text generation (thread titles, commit messages, PR text, branch names and review guides) is not in
the totals for Codex or Claude Code 2.0.63 and newer, because those runs save no session history.

The server keeps derived usage records for 92 days by default, based on each event's timestamp.
Touching or updating a transcript does not extend an old record's retention. To change the window,
set `usageHistoryRetentionDays` in `<T3 home>/userdata/settings.json` to a number of days such as
`365`, or to `"unlimited"`. Usage views still show at most 90 days. Startup, settings changes and
usage refreshes prune expired records and their cached identifiers. Deleted native files and roots
are removed from derived history when the source is checked; the cache does not preserve deleted
transcripts. Raising retention permits older records to be read again only if the selected source
still has them. While settings cannot be read, existing derived records are not newly persisted.

OpenCode reads its SQLite database and older JSON history. Antigravity reads local conversation
databases, including T3-managed profiles, after the corresponding instance is selected. Set
`OPENCODE_DATA_DIR` or `ANTIGRAVITY_DATA_DIR` on the instance to choose another data directory;
comma-separated paths select multiple directories. Antigravity backup and IDE roots are excluded
from default discovery. Include one only by explicitly setting its path on a selected instance.

Cursor account history and Cursor/Grok subscription quotas are unavailable in T3 because their
billing interfaces do not have a supported public integration. Use the [Cursor dashboard](https://cursor.com/dashboard)
or your [Grok account](https://grok.com/) for account totals. T3 does not reuse native tokens for
private billing endpoints. Old derived Cursor account caches are removed on startup. Native
session usage remains available where the agent reports it; missing tokens are not estimated
from conversation text.

Usage includes only enabled instances with the corresponding usage permission. Custom homes follow
the account's home setting or its `CODEX_HOME`, `CLAUDE_CONFIG_DIR`, or `GROK_HOME` environment
variable. Pi reads `~/.pi/agent/sessions`, or the `sessions` directory under
`PI_CODING_AGENT_DIR`. Set `PI_CODING_AGENT_SESSION_DIR` to read a different session directory.
To include sessions saved through `--session-dir` or Pi's `sessionDir` setting, set this environment
variable to the same directory. Pi includes recorded tool and summary costs under `Tools/summaries`.
Muse Code reads native session history, including child sessions, from the home reported by the
configured Muse CLI. Its environment settings, including `XDG_DATA_HOME`, apply. Models without
known prices still contribute tokens and appear as unpriced; set custom prices to estimate their cost.
Use absolute paths or `~/` paths in the account's environment settings; relative environment paths
depend on each project's working directory and cannot be reliably discovered by Usage. Accounts
sharing a history directory count once.

The server saves its first hostname in `<T3 home>/usage-host-id`, so a recreated container keeps
its usage identity when T3 home is persisted. Set `T3CODE_HOST_ID` to choose the identity
explicitly. Usage responses expose stable opaque IDs instead of the raw hostname, local path,
and volume identity. Clients can still recognize a shared source and count it once. Existing
legacy servers may return raw identities until upgraded. Provider status caches retain model
capabilities and installation metadata; account identity, authentication state, quotas, local
runtime paths, skills, and messages are refreshed from the live provider after a restart.

Transcript scans skip symlinks and nonregular files, check that files stay within the selected
root, and stop at the size seen when the read starts. Files and decompressed contents larger than
512 MiB are skipped; an unreadable source reports incomplete usage. Stale temporary usage-cache
writes are removed using the usage writer's own prefix; unrelated temporary files are preserved.

When your app and server support different providers, usage totals may cover only the providers
your app understands. Update the app to include newly supported providers.

On web and desktop, use the environment dropdown to select costs, tokens, and limits. The current
environment starts selected when available; otherwise choose an environment first. Other
environments are queried only after you select them. On mobile, choose environments from the filter
menu before usage is loaded. The dropdown shows which selected environments are still scanning;
results appear as each one responds, and figures still updating are dimmed.

If recent work is missing or a new model shows no cost, refresh to rescan session history and
update model pricing.

## Set custom model prices

On web or desktop, open the environment dropdown on **Usage**, then choose **Model prices** to add,
edit, or reset a model's estimated price. **Apply to** starts with your current Usage filter;
choose all environments or select individual destinations. Enter the exact model ID and USD
rates per million input and output tokens. You can enter any model ID, including models
without public pricing. When a model on **Usage** has no known price, select it under
**Breakdown** and choose **Set price** to open this table with that model added.

Cache read and cache write rates are optional and use the input rate when blank. Enter `0` for
tokens that are free. Saved prices replace automatic pricing for all of that environment's
history and are shared with clients connected to it. When environments have different prices,
cells show **Mixed**. Edit rates directly in the table, then choose **Save changes** to apply all
edited rows. Untouched cells keep each environment's rate. Select one environment to inspect its
prices. **Reset to automatic** marks a model's override for removal when you save; you can undo
it before saving.

To count one model as another, such as a preview model under its released name, enter the target
model ID under **Map to**. The mapped model no longer appears on **Usage**: its tokens and cost
move to the target model and use the target's price. Clear **Map to** or reset the row to show
the model on its own again.

Each destination reports whether the change saved. Offline or unavailable environments are
marked **Not saved**. Reconnect them and choose **Retry failed saves** to finish the same change
without writing again to environments that already saved. Changes are not queued after you close
the dialog.

## Show only some models

To count only some models, or to leave some out, add `usageModelFilter` to the server's
`settings.json` in its `userdata` directory, such as `~/.t3/userdata/settings.json`:

```json
{
  "usageModelFilter": {
    "include": [{ "provider": "claude", "model": "orbit-1" }, { "model": "orbit-2" }],
    "exclude": [{ "model": "drift-9" }]
  }
}
```

`include` keeps only the listed models and `exclude` leaves the listed models out. `provider` is
one of `claude`, `codex`, `cursor`, `grok`, `opencode`, `antigravity`, `pi`, or `muse`; omit it
to match a model ID from any provider. Use the model ID that Usage shows without **Map to**, such
as a provider-prefixed ID for Pi. Filters apply before **Map to**, so a model you leave out is not
counted under its mapped name. Usage applies each environment's own filter. Remove the setting to
show every model again.

If the setting is invalid, Usage ignores it and shows every model, and the next save of any other
setting removes it from `settings.json`.

## Track subscription limits

**Usage → Limits** pools enabled accounts with **Account-wide usage** permission per provider, so with several Codex
or Claude accounts across your enabled environments and hubs you read one number per window rather than a
list. Each window card shows how much of the pool is left and a bar with one segment per account,
kept in the same column across windows. Accounts are ordered by their next 5-hour refill, soonest
first. For an account with no weekly quota left, this is when its session becomes usable again.
The first available window is used when no account reports a 5-hour limit. A gap means the
account does not report that window. When the provider reports reset times, the card also says
when the next reset lands and how much it hands back. The hatched
part of a segment is what that reset restores. Tap a segment or account row for the account's plan,
where it is signed in, and its reset time. On web, you can hover too. Native Codex accounts
with banked reset credits show a ticket count and the **Use reset** action in the account details.
Claude and hub accounts do not offer reset-credit redemption. Manage those accounts in their
native clients. On narrow screens, numbered rows below
the bar show each account's quota, countdown, and credits. Tap a row to open its details.

The same account signed in on more than one environment, or reported by a hub as well, counts once.
Filter with the environment dropdown to see what a single machine has.

When a Claude or Codex account has no overall weekly quota left, its pooled session contribution
shows 0% left. The next refill depends on both reset times: an exhausted session must also reset,
and a partly spent session may only regain its unused portion when the week resets. Missing or
stale reset times have no refill estimate; refresh Limits for a new reading. Claude's
model-specific weekly allowances keep their reported values.

Opening Limits checks the selected connected environments automatically. Each client waits at
least five minutes between automatic checks of an environment, including after a failed check.
If a window still looks stale, refresh Limits to re-check the selected, opted-in providers and sources.
A failed account probe may show an explicitly labeled previous reading for the same known account;
unknown identities, sign-out and account changes cannot reuse another account's quota.

Pick `/usage-limits` from the composer's command menu, or send it as a message, to check the
current model's limits without leaving the conversation. The result opens above the composer and
closes when you dismiss it or send your next message. It uses the same snapshot as **Usage → Limits**, so it does not run the agent or refresh
anything. The command is offered only for providers that appear under **Usage → Limits**.

To keep them in view on web and desktop, turn on **Usage limits** in **Settings → Appearance → Thread details**, or right-click the thread details card.
The bottom of the thread details card then shows how much is left in each limit window of the
current provider account. Some windows, such as a weekly Opus limit, count only one model. Hover a
row to see when it resets and your pace. Turn on **Context window** to also show the thread's
context use against the model's limit. A tick on the bar marks where the provider compacts
automatically, when it reports that point.

OpenCode Go reports its session, weekly, and monthly allowance when OpenCode runs locally in
the environment. T3 cannot report limits for external OpenCode servers because their credentials
belong to the remote server. Limits need an OpenCode Go API key, or an OpenCode Console connected
in OpenCode with an API key. A Console browser sign-in alone does not report them. You can also add
your Go API key as `OPENCODE_API_KEY` in the OpenCode instance's **Environment variables**, then
refresh provider status.

Cursor and Grok account quotas show as unavailable. Consult their native account dashboards;
local session totals and native context usage are independent of subscription limits.

Muse Code reports its session and weekly windows and its tier once the Muse CLI has run in a thread.
Until then it shows no limits. Readings are not kept across a server restart.

API-key accounts may not report subscription limits. This also applies to Claude connections
using a proxy through `ANTHROPIC_AUTH_TOKEN`.

## Connect a CLIProxyAPI hub

To see pooled accounts, open **Settings → Providers → Usage providers → Add hub**. Choose the
environment that will connect to the hub and enter its URL and management key.

T3 reads the hub's documented account and model inventory for Codex, Claude, xAI
(shown as Grok), and Antigravity. Account quotas and reset credits are unavailable:
T3 does not ask the hub to call private provider endpoints or impersonate a provider client.

The hub independently controls its configured credentials. Its management key grants access
to that account inventory, so only connect a hub you intend to authorize. Configure the
provider separately if you want agent requests to pass through it. Remove the hub from the
same settings section when you no longer need its inventory.

## Connect an HTTP quota source

In **Settings → Providers → Usage providers → Add HTTP source**, choose the environment that can
reach your quota server and enter the full endpoint URL. If the endpoint requires authentication,
supply a bearer token. The selected T3 environment sends a read-only GET with
`Accept: application/json` and shows the result in **Usage → Limits**.

Return JSON in this format, with stable IDs for accounts and their windows.

```json
{
  "version": 1,
  "accounts": [
    {
      "id": "primary",
      "label": "My coding plan",
      "providerInstanceId": "work-codex",
      "windows": [
        {
          "id": "monthly",
          "kind": "monthly",
          "label": "Monthly budget",
          "usedPercent": 35,
          "resetsAt": "2026-12-01T00:00:00Z"
        }
      ]
    }
  ]
}
```

Set `kind` to `session`, `weekly`, `monthly`, or `other`. Use a percentage from 0 to 100 and
omit `resetsAt` when the reset time is unknown. Your quota server handles the upstream provider
credentials and APIs. Set the optional `providerInstanceId` to the exact instance ID configured for that environment
in **Settings → Providers**. The account’s quota windows then appear in the
thread details usage card on web and desktop when that instance is selected. Accounts without
a binding still appear in **Usage → Limits**.

## Subscription usage widget

Add **Subscription usage** from your iOS or Android widget gallery to see remaining Codex and
Claude quotas. Tap it to open **Usage → Limits**; on Android this works while T3 is running in
the background, otherwise open the app from the launcher. On iOS, use **Edit Widget** to choose
Session, Weekly, or both for each provider. Reopen T3 to refresh expired readings.

## Keyboard shortcuts

On web and desktop, open Usage from the command palette. While on Usage,
press `C`, `T`, or `L` for Cost, Tokens, or Limits while not typing in a field.
Use `Ctrl+Shift+1/2/3/4` (`Cmd+Shift+1/2/3/4` on macOS) for the past
24 hours, 7 days, 30 days, or 90 days. Period shortcuts do nothing on Limits.
Press `Escape` to return to the previous page. Customize these shortcuts in
**Settings → Keybindings**.
