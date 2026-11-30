import { ProviderDriverKind } from "@t3tools/contracts";
import { defineProviderClient } from "@t3tools/provider-core/client";

import { GrokSettings } from "./settings.ts";

export const grokClient = defineProviderClient({
  driverKind: ProviderDriverKind.make("grok"),
  label: "Grok",
  modelFamilies: ["Grok "],
  acpRegistryAgentIds: ["grok-build"],
  settingsSchema: GrokSettings,
  icon: {
    viewBox: "0 0 24 24",
    fill: { light: "#171717", dark: "#e5e5e5" },
    paths: [{ d: "M4 5h16v14H4zM7 8v8h10V8z", fillRule: "evenodd" }],
  },
});
