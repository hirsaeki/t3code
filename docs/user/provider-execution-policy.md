# Provider execution policy

T3 Code checks the destination provider, its effective authentication and the way a
request started before dispatching automated work. A paid subscription, a working
login or an API-shaped local server does not by itself establish permission for
every integration. Native automation that a provider documents remains available
under that provider's account and organization rules.

## Choose a provider's automation setting

In **Settings → Providers**, select a provider and find **Automation policy**.
On mobile, the same controls appear in the environment's provider settings.
**Relax precautionary restrictions** is off by default. Each provider has an
independent choice, shared by all its accounts and custom instances on that
environment. Changing Antigravity's choice, for example, does not change Claude's
or Codex's choice.

Enable the setting only after checking the rules for the account and route you
intend to use. It relaxes T3's precautionary restrictions where applicable; it
does not grant contractual permission, select a different billing account or
convert a subscription into API billing. Turning it off restores conservative
checks for subsequent dispatches. It does not cancel a request already sent.

The existing permission to manage providers is required to change the setting.
Managed environments can lock it. Agent-facing environment preferences do not
expose this control, and there is no per-task bypass flag. Required consent,
authentication, account boundaries, sandboxing, tool approvals and organization
policies continue to apply when the setting is on.

Choosing a new managed ChatGPT account for a helper turns **AI text helpers** off.
Review the helper destinations, then enable that existing switch again. This also
applies to project overrides, source-control writers, review guides, transcript
helpers and changing a selected native Codex instance to managed sign-in. An
explicit enable in the same settings update applies to the new destinations.

## Which requests are checked

| Request                                                              | Policy context                                                                                                            |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Your direct prompt in a thread                                       | Interactive use of that thread's selected provider and account.                                                           |
| Agent delegation or a request submitted through T3's MCP tools       | External delegation, even if the original task began with your prompt.                                                    |
| A workflow step, schedule or other application-started continuation  | Background execution. Enqueueing while permitted does not authorize a later dispatch after the policy or account changes. |
| A title, branch name, commit message or pull request text helper     | Helper execution. Existing **AI text helpers** enablement applies only to that purpose.                                   |
| Conversation reconstruction, provider handoff or replay after rewind | History replay. Native resume and native compaction do not imply permission to inject a reconstructed conversation.       |

Checks apply to the actual destination instance. Renaming an instance, picking the
same driver in another environment or changing a model does not grant an exception.
When authentication cannot be established for a restricted path, T3 stops before
dispatch and explains which supported route or setting is needed.

These checks cover T3-controlled dispatch, not arbitrary terminal commands or
external tools. Google's updated [terms, section 6](https://antigravity.google/terms)
and [FAQ](https://antigravity.google/docs/faq) permit native Antigravity harness
orchestration through supported interfaces, including ACP and headless CLI use.
T3 permits verified personal Google OAuth for native agent delegation, workflows
and schedules. The business OAuth automation toggle still applies to enterprise
agreements; T3 does not enable personal OAuth text helpers or history replay in
this change. Credential reuse outside the official runtime, runtime bypass,
raw-model proxying and sharing individual entitlements across users remain
prohibited. An owner or an agent with full filesystem access can still change
local settings or invoke native tools directly. The automation setting is not an
operating-system sandbox.

## Provider and authentication matrix

The sources below were reviewed on **2026-12-01**. These are implementation
decisions for the listed T3 integrations, not a statement that every service has
the same subscription terms. Source documentation can change independently of
the locally installed CLI. When the source does not establish a permission, the
table says so rather than treating absence of a statement as approval or a ban.

| Integration and route                                         | Evidence and scope                                                                                                                                                                                                                                                                          | T3 default and effect of the setting                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Antigravity, personal Google OAuth**                        | [Section 6 of the revised terms](https://antigravity.google/terms) and the [FAQ](https://antigravity.google/docs/faq) permit unmodified native harness orchestration via supported interfaces. | Verified native ACP interaction, delegation and background agent work are available by default, independently of the precautionary toggle. T3 retains its text-helper and injected-history restrictions; these are application limits, not a claim that the revised terms prohibit all such uses. Native resume, compaction and subagents remain supported. |
| **Antigravity, Gemini Enterprise OAuth**                      | The [authentication routes](https://antigravity.google/docs/install) identify a business route, but the revised personal terms do not establish every enterprise agreement's orchestration rights.                                                                                 | Conservative restrictions apply to automation and replay. A provider owner can relax those precautionary checks after verifying the applicable agreement. Auth must be verified as the business route.                                                                                                                                                                                        |
| **Antigravity, Gemini API key or Agent Platform / Vertex AI** | Explicit API/cloud methods have their own project, account and billing configuration in the [native authentication documentation](https://antigravity.google/docs/install).                                                                                                                 | Supported automation remains available when this is the effective selected method. T3 does not use an ambient key or a cached OAuth session as proof of API billing.                                                                                                                                                                                                                          |
| **Claude Agent SDK**                                          | Anthropic's [legal and compliance guidance](https://code.claude.com/docs/en/legal-and-compliance) distinguishes native Claude Code use from third-party routing; the [Agent SDK overview](https://platform.claude.com/docs/en/agent-sdk/overview) documents supported SDK authentication.   | The embedded SDK requires verified API or supported cloud authentication before each SDK prompt, including helpers. A Claude.ai subscription, cached OAuth login or token does not satisfy that check. The toggle does not change it. A separately installed native Claude Code terminal remains governed by its own supported terms.                                                         |
| **Codex, native CLI / app-server login**                      | Codex documents [non-interactive execution](https://developers.openai.com/codex/noninteractive/) and its [app-server integration](https://developers.openai.com/codex/app-server/).                                                                                                         | Supported native automation remains available for a known authenticated route. Native Codex authentication is not classified as managed Sign in with ChatGPT merely because both may use a ChatGPT account.                                                                                                                                                                                   |
| **Codex, managed Sign in with ChatGPT**                       | The [Sign in with ChatGPT terms](https://openai.com/policies/sign-in-with-chatgpt-terms/) place conditions on account ownership, user permission and background use. They do not make a plan a general model API for other agents.                                                          | Owner interaction and expressly enabled AI text helpers are supported within the associated account boundary. Generic delegation, MCP exposure, workflows and schedules do not have applicable purpose- and account-bound consent in this integration and remain blocked. Relaxing the toggle is not consent. Revoked helper enablement or a changed account invalidates queued helper work.  |
| **Cursor SDK**                                                | The [TypeScript SDK](https://cursor.com/docs/sdk/typescript) supports local/cloud agents using user or service-account API keys. Browser SDK login mints a stored user key. [Key ownership and permissions](https://cursor.com/docs/security/api-keys) still apply.                         | Documented native automation remains available when authenticated. T3 does not impose a general OAuth or subscription ban. A Cursor key grants Cursor access; it is not an independently billed Anthropic or OpenAI API key.                                                                                                                                                                  |
| **Grok Build**                                                | [Headless and scripting](https://docs.x.ai/build/cli/headless-scripting) explicitly documents scripts, bots and ACP use with local authentication or an API key. [Enterprise authentication](https://docs.x.ai/build/enterprise) documents per-model precedence and administrator controls. | Documented native automation remains available when the effective method is known. T3 does not equate the mere presence of `XAI_API_KEY` with the request's billing path.                                                                                                                                                                                                                     |
| **Kiro CLI**                                                  | The current [headless guide](https://kiro.dev/docs/cli/headless/) permits stored login or API-key authentication. Its [authentication guide](https://kiro.dev/docs/getting-started/authentication/) says an active browser login takes precedence over `KIRO_API_KEY`.                      | Supported native automation remains available for a known authenticated account. T3 uses the CLI's `whoami` account type, not an inactive environment key, to identify the route. Kiro account and organization governance continue to apply.                                                                                                                                                 |
| **OpenCode, local models or customer API endpoints**          | OpenCode's [provider documentation](https://opencode.ai/docs/providers/) documents local runtimes, custom endpoints and API/cloud routes. Its [CLI account guide](https://opencode.ai/docs/cli/providers/) documents saved-account precedence.                                              | Direct interactive use is preserved. Automated work requires evidence for the selected downstream model's effective route. The OpenCode server's own loopback URL or connection password does not establish local inference or customer API billing. See the route limitations below.                                                                                                         |
| **OpenCode, downstream subscription or plugin route**         | OpenCode's provider guide lists multiple upstream account integrations. OpenCode's source license and model catalog do not grant additional upstream account rights.                                                                                                                        | Direct native interaction remains available. The current integration does not establish the required downstream permissions for OAuth/subscription automation, so that route remains blocked even with the toggle enabled. Unsupported wrappers and unknown effective routes also remain blocked. This is a limit of the verified T3 integration, not a universal ban on native OpenCode use. |
| **Pi**                                                        | Pi documents [embedding and automation](https://docs.pi.dev/latest), [providers](https://docs.pi.dev/latest/providers) and [subscription connections](https://docs.pi.dev/latest/subscriptions). Its model providers and extensions can use different upstream accounts.                    | Direct use is preserved. T3's current `pi` authentication summary indicates an available Pi inventory, not a verified billing method for every selected model. Unestablished downstream automation permissions use conservative checks; unknown effective authentication stays blocked.                                                                                                       |
| **Muse Code**                                                 | Meta documents [authentication](https://dev.meta.ai/docs/muse-code/auth) and [headless/CI execution](https://dev.meta.ai/docs/muse-code/extending). An explicit API key takes precedence over a saved browser login.                                                                        | Direct use is preserved. The existing Muse provider status does not verify login, so it cannot by itself authorize a restricted automated request. Contributor-mode and organization data-use settings are independent of this toggle; see [Muse setup](./providers-muse.md).                                                                                                                 |
| **fx**                                                        | [fx's native documentation](https://fx.sh/docs) includes scripting, ACP and several backends, including custom endpoints and subscriptions. A backend's own account terms remain relevant.                                                                                                  | Direct use is preserved. The current status label is not sufficient evidence for every selected backend's effective authentication. Unknown restricted routes remain blocked; the toggle does not turn a wrapper login into API billing.                                                                                                                                                      |
| **Generic ACP command or Registry agent**                     | [ACP authentication](https://agentclientprotocol.com/protocol/authentication) describes negotiation, not universal billing, account isolation or contractual rights for every registered agent. See [T3's ACP setup](./providers-acp.md).                                                   | Direct native use is preserved. Registry inclusion, protocol compatibility and a reported model do not authorize automation. Unknown effective authentication remains blocked; known routes with uncertain permissions use conservative checks that an owner may relax.                                                                                                                       |

## Authentication evidence and version scope

This review uses the dependencies pinned by this T3 revision: Claude Agent SDK
**0.3.321**, Cursor SDK **1.5.0**, Muse SDK **1.4.6**, OpenCode v1 SDK
**1.15.13** from the lockfile, and the OpenCode v2 client/protocol/schema
**2.0.28**. The native Codex, Grok, Kiro, Pi, fx, Antigravity and Registry
executables are installed separately and must pass T3's existing compatibility
checks. A newer runtime does not automatically widen the policy.

OpenCode illustrates why transport authentication and model authentication must
be separate. Its v1 provider snapshot reports an available OpenCode catalog, and
its v2 catalog includes resolved provider/model settings. Neither fact alone
proves the credential used at dispatch. In the pinned v2 runtime, the
[model resolver](https://github.com/anomalyco/opencode/blob/v2.0.28/packages/core/src/model-resolver.ts)
can override catalog credentials with the active integration connection. The
[connection metadata](https://github.com/anomalyco/opencode/blob/v2.0.28/packages/schema/src/connection.ts)
can describe a key, OAuth connection or external credential source without
exposing the secret. T3 reads that active-first metadata for the selected model,
so an active OAuth connection takes precedence over an unused environment or
catalog API key. Verified native key connections and explicit API settings without
an overriding connection remain available. Known local runtimes also require an
actual loopback model endpoint; a local OpenCode transport is insufficient.
Custom authentication headers, variants that can change the authentication route,
unsupported wrappers and failed metadata reads stay unknown. Cached model names
are still displayed after a read failure, but their old authentication evidence
cannot authorize a new automated dispatch. T3 does not scan stored credential
values to guess which account is active.

After changing native account or endpoint configuration, refresh provider status.
The destination's effective account still governs execution; another account in
the same environment cannot supply missing authorization. Existing account
isolation and native credential-storage limitations remain documented in each
provider's setup guide.

## If a request is blocked

Read the reason attached to the failed request. Verify the destination instance,
selected model and effective sign-in method. Where the provider supports it,
explicitly select an API/cloud account or a supported local route and refresh
provider status. Retry only after the required route or permission is established.

For a precautionary restriction, the provider owner may use the setting above
after reviewing the account's applicable terms. For a mandatory restriction,
unknown authentication or missing applicable consent, switching the toggle on
does not resolve the cause. T3 does not silently fall back to another account,
provider or paid API when a check rejects the selected route.
