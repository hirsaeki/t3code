/**
 * fx's client definition: settings form, label, and glyph.
 * Browser- and React Native-safe.
 *
 * @module provider-fx/client
 */
import { ProviderDriverKind } from "@t3tools/contracts";
import { defineProviderClient } from "@t3tools/provider-core/client";

import { FxSettings } from "./settings.ts";

export const fxClient = defineProviderClient({
  driverKind: ProviderDriverKind.make("fx"),
  label: "fx",
  featured: false,
  settingsSchema: FxSettings,
  icon: {
    viewBox: "0 0 24 24",
    fill: { light: "#171717", dark: "#e5e5e5" },
    paths: [{ d: "M4 5h16v14H4zM7 8v8h10V8z", fillRule: "evenodd" }],
  },
});
