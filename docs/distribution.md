# t3-fork distribution

`t3-fork` is the independently maintained hirsaeki fork of T3 Code. It is not affiliated with,
endorsed by, or operated by T3 Tools, Inc. Original copyright notices and the upstream MIT license
remain in [LICENSE](../LICENSE). The source license does not grant rights to upstream trademarks.

## Identity and updates

| Surface                           | Fork identity                                                         |
| --------------------------------- | --------------------------------------------------------------------- |
| npm package and installed command | `t3-fork`                                                             |
| Desktop application               | `t3-fork (Beta)` / `t3-fork (Nightly)`                                |
| Desktop and mobile application ID | `com.hirsaeki.t3fork`, with development / preview suffixes            |
| Application URI                   | `t3-fork://`, `t3-fork-dev://`, mobile preview `t3-fork-preview://`   |
| Default application state         | `~/.t3-fork`; separate Electron profiles `t3-fork-v2` / `t3-fork-dev` |
| Releases and update source        | <https://github.com/hirsaeki/t3code/releases>                         |
| Maintainer and issue contact      | <https://github.com/hirsaeki/t3code/issues>                           |

Internal workspace package names, `T3CODE_*` configuration names, wire fields, and the archive's
`t3` executable retain compatibility. They are not public package or application identities.
An explicit `T3CODE_HOME` override is still supported; do not point concurrent applications at the
same state directory. The fork does not import the upstream Electron profile automatically.

A self-hosted operator must configure their own `T3CODE_HOSTED_APP_URL`, relay and Clerk credentials.
The fork does not fall back to the upstream hosted approval service. Mobile OTA updates are off
unless both `T3_FORK_EXPO_PROJECT_ID` and `T3CODE_MOBILE_UPDATES_ENABLED=1` are set. Configure your own
`T3_FORK_EXPO_OWNER`, `T3CODE_APPLE_TEAM_ID`, optional `T3_FORK_APP_HOST`, and
`T3_FORK_PASSKEY_RP_ID` for signed builds and domain association. No upstream Expo project,
Apple signing team, or associated domain is supplied as a default. Store publication requires the
operator's accounts; these source changes do not imply that a fork App Store listing exists.

The web app's `public/.well-known/apple-app-site-association.json` and `assetlinks.json` ship with
empty association lists. To enable mobile thread links, populate them before deploying the hosted
web app with your own Apple team and fork bundle IDs, and Android package IDs and signing-certificate
SHA-256 fingerprints. Serve them on the domain configured by `T3_FORK_APP_HOST`; the environment
variables do not generate these files. Passkey association on `T3_FORK_PASSKEY_RP_ID` is configured
separately with the authentication provider.

## Artifact license coverage

The npm launcher and every staged runtime carry the root MIT `LICENSE`. The archive root's
`third-party-licenses.json` is generated **after the production dependencies are installed**, from
that installed graph. Missing required dependencies, missing notices, and unreviewed custom
licenses stop packaging. The desktop's main application and Windows server ASAR each carry this
inventory. Web/mobile About pages retain the bundle inventory, including root MIT, pinned ACP
schemas, Codex generated protocol license/NOTICE, and other adapted assets.

Native helpers carry their own `third-party-licenses.json` beside their executables. Cargo
`metadata --locked --filter-platform` supplies exact crate versions and source directories after
the native build; notices come from those downloaded crate sources. This covers the resource
monitor and KDE/Hyprland capture helpers. Hyprland protocol XML notices are retained as well.
Cached native builds still need the Cargo source graph to regenerate their notices.

The generated protocol attribution pins are:

- ACP: `schema-v1.21.0` and `schema-v2.0.0-alpha.3`, Apache-2.0,
  <https://github.com/agentclientprotocol/agent-client-protocol>.
- Codex app-server protocol: `687a119f0fcaace47e1f1abcc77cec6c813fd6da`, Apache-2.0 plus upstream
  NOTICE, <https://github.com/openai/codex/tree/687a119f0fcaace47e1f1abcc77cec6c813fd6da>.

CI packs and extracts the npm launcher and Windows server ASAR in focused tests, then builds and
smokes a real Linux CLI archive, checking that MIT and native/runtime inventories survived packing.
Release packaging regenerates inventories for each target. Platform signing and store validation
remain platform release checks; a Linux CI success does not stand in for them.

## Exact-version SDK redistribution review

Review date: 2026-11-28. The following decisions are narrowly scoped to this application's
integration. They do not relabel the SDKs as open source, grant standalone resale rights, or
replace the providers' current contractual conditions.

| Package and reviewed version                                                    | Primary evidence and distribution conditions                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@cursor/sdk` and its published platform packages, `1.5.0`                      | [Cursor TypeScript SDK](https://cursor.com/docs/sdk/typescript#single-file-bundles-and-compiled-executables) documents compiled application embedding and in-product agents. Keep the SDK and its platform assets unmodified, preserve the package terms, and use it as an integration under [Cursor's terms](https://cursor.com/terms-of-service).                                                                                                                                                                     |
| `@anthropic-ai/claude-agent-sdk` and its published platform packages, `0.3.321` | [Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview) documents customer products. [Claude Code compliance guidance](https://code.claude.com/docs/en/legal-and-compliance#can-customers-offer-claude-code-in-their-products) permits integrated preinstallation under Commercial Terms, requires an unmodified binary and built-in authentication, and requires each user's own credentials/direct billing. Preserve the SDK's license/README; the app normally supplies the separately installed Claude CLI. |

The exact names, versions, source URLs, and rationale are recorded in
[third-party-licenses.config.json](../third-party-licenses.config.json). A changed custom-licensed
version must be reviewed before a build can pass. An existing notice file alone is insufficient.
All package license texts remain unchanged. This records the maintainers' implementation decision
from the cited primary guidance, not a legal guarantee covering every downstream use.

### License identifiers and selected alternatives

The gate compares SPDX license identifiers without regard to case, as required by
[SPDX's case-sensitivity rules](https://spdx.github.io/spdx-spec/v2.3.1/SPDX-license-expressions/#d2-case-sensitivity).
It preserves the declared text in the inventory. Legacy labels are reviewed per package and version:
`@nornagon/put` 0.0.8's `MIT/X11` label is recorded as MIT, and `pause-stream` 0.0.11 retains its
MIT-or-Apache-2.0 choice. JSZip 3.10.1 is distributed under the MIT alternative expressly offered by
[its versioned license](https://github.com/Stuk/jszip/blob/v3.10.1/LICENSE.markdown).
These records do not approve unrelated licenses or later package versions; the complete installed
copyright and license files are retained.

### HEIC decoder source and replacement

The web client bundles `heic-to/csp` 1.5.2, whose source identifies libheif 1.22.2 and libde265 1.0.16.
The package's original LGPL notice stays in its inventory entry. A supplemental inventory entry
ships the upstream libraries' complete COPYING files, including the GPL and LGPL, and
[source access and recombination instructions](../third-party-licenses/heic-to-source.NOTICE).
The CSP build is asm.js; the fork bundles it without editing the library sources.

Release maintainers must publish the application source for the exact artifact tag, verify that
the linked library sources remain downloadable, and provide an equivalent mirror if necessary.
[GPLv3 section 6(d) and the GNU FAQ](https://www.gnu.org/licenses/gpl-faq.html#SourceAndBinaryOnDifferentSites)
permit source on another server while keeping availability the distributor's responsibility.
Recipients can rebuild the codec and application together from the supplied source/build scripts.
The native codec rebuild has not been independently reproduced in this development environment.

## Artwork ledger

| Asset                                                                                                                                     | Source and rights decision                                                                                                              | Shipped behavior                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Fork app icon and wordmark glyph                                                                                                          | Original geometric code in `scripts/lib/fork-brand-assets.ts` and the web/mobile glyph components, under the repository MIT license     | PNG/ICO outputs are generated during configuration/build; no upstream icon is selected.                           |
| Upstream app icon, wordmark, DMG artwork                                                                                                  | Original T3 Code branding; source MIT is not trademark permission                                                                       | Replaced by the fork glyph, plain product name, and neutral DMG background.                                       |
| Built-in provider marks: OpenAI/Codex, Anthropic/Claude, Cursor, Grok, fx, Kiro, Muse, Pi, OpenCode, Antigravity, OpenRouter, Ollama, ACP | Prior provenance is preserved in git history and existing notices; independent trademark-use approval was not established for this fork | Neutral glyphs or plain provider initials replace the artwork; service names remain ordinary identification text. |
| Remote ACP registry icon URLs                                                                                                             | Registry metadata is not evidence of image or trademark permission                                                                      | The fork renders a neutral fallback and does not fetch these images.                                              |

Historical upstream source assets may remain in the repository for history/tooling, but the fork's
application asset selectors do not package or render those marks. Any new artwork needs an explicit
source/license review before enabling it in distributed builds.

## Privacy and operator

The operator of builds from this repository is the hirsaeki fork maintainer, contacted through
[the repository](https://github.com/hirsaeki/t3code/issues). Upstream T3 Tools privacy statements do
not describe the fork operator's processing. Do not post credentials or private project data in a
public issue. A third party deploying this source must identify its own operator and contact.

[Diagnostics controls and destinations](user/telemetry.md) describe the default-off diagnostics,
explicit opt-ins, local retention, and external destinations. Provider authentication, prompts,
files, and inference requests use the provider configured by the user and its own account terms.
Model download provenance and the withheld Parakeet conversion are documented in
[Voice input](user/voice-input.md#model-sources-and-licenses).
