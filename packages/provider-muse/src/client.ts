import { ProviderDriverKind } from "@t3tools/contracts";
import { defineProviderClient } from "@t3tools/provider-core/client";

import { MuseSettings } from "./settings.ts";

export const museClient = defineProviderClient({
  driverKind: ProviderDriverKind.make("muse"),
  label: "Muse Code",
  modelFamilies: ["Muse "],
  settingsSchema: MuseSettings,
  icon: {
    viewBox: "0 0 24 24",
    fill: { light: "#171717", dark: "#e5e5e5" },
    paths: [{ d: "M4 5h16v14H4zM7 8v8h10V8z", fillRule: "evenodd" }],
  },
});
