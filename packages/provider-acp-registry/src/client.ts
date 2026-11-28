import { ProviderDriverKind } from "@t3tools/contracts";
import { defineProviderClient } from "@t3tools/provider-core/client";

import { AcpRegistrySettings } from "./settings.ts";

export const acpRegistryClient = defineProviderClient({
  driverKind: ProviderDriverKind.make("acpRegistry"),
  label: "ACP Registry",
  settingsSchema: AcpRegistrySettings,
  hasDefaultInstance: false,
  icon: {
    viewBox: "0 0 24 24",
    fill: { light: "#171717", dark: "#e5e5e5" },
    paths: [{ d: "M4 5h16v14H4zM7 8v8h10V8z", fillRule: "evenodd" }],
  },
});
