import { ProviderDriverKind } from "@t3tools/contracts";
import { defineProviderClient } from "@t3tools/provider-core/client";

import { KiroSettings } from "./settings.ts";

export const kiroClient = defineProviderClient({
  driverKind: ProviderDriverKind.make("kiro"),
  label: "Kiro",
  featured: false,
  badgeLabel: "Early Access",
  settingsSchema: KiroSettings,
  environmentFields: [
    {
      name: "KIRO_API_KEY",
      label: "Kiro API key",
      description: "Optional. Signs in without `kiro-cli login` (Kiro Pro and above).",
      placeholder: "Paste API key",
      sensitive: true,
    },
  ],
  icon: {
    viewBox: "0 0 24 24",
    fill: { light: "#171717", dark: "#e5e5e5" },
    paths: [{ d: "M4 5h16v14H4zM7 8v8h10V8z", fillRule: "evenodd" }],
  },
});
