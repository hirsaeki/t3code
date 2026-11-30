import type { ProviderDriverKind } from "@t3tools/contracts";
import { mFallback, msg } from "gt-i18n";
import type { MFunctionType } from "gt-i18n/types";

export const PROVIDER_AUTOMATION_NOTICE = msg(
  "Applies to delegation, workflows, schedules and helpers for every account of this provider on this device. Relaxing checks grants no contractual permission. Required consent, account boundaries, known authentication and security policies still apply. Turn off to restore conservative checks before the next dispatch.",
);

export function providerAutomationDetail(
  driver: ProviderDriverKind,
  resolve: MFunctionType = mFallback,
): string {
  switch (driver) {
    case "antigravity":
      return resolve(
        msg(
          "Relaxes business OAuth automation checks. Consumer OAuth delegation and unverified authentication stay blocked.",
        ),
      );
    case "claudeAgent":
      return resolve(
        msg(
          "The Agent SDK still requires supported API or cloud authentication; subscription routing stays blocked.",
        ),
      );
    case "codex":
      return resolve(
        msg(
          "Native Codex automation is supported. Managed ChatGPT helpers still need consent; other managed automation stays blocked.",
        ),
      );
    case "cursor":
    case "grok":
    case "kiro":
      return resolve(
        msg(
          "Supported native automation remains available. Account permissions and administrator limits still apply.",
        ),
      );
    case "opencode":
      return resolve(
        msg(
          "Verified OpenCode 2 local and customer API routes remain available. Unknown downstream authentication stays blocked.",
        ),
      );
    default:
      return resolve(
        msg(
          "Only precautionary automation limits can be relaxed. Unsupported or unknown restricted authentication stays blocked.",
        ),
      );
  }
}
