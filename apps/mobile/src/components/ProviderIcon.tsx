import { View } from "react-native";
import {
  normalizeProviderAccentColor,
  providerAccentForegroundColor,
  providerInstanceInitials,
} from "@t3tools/client-runtime/state/provider-instance-display";
import { resolveOfficialAcpRegistryIconUrl } from "@t3tools/contracts";
import { getProviderClient } from "@t3tools/client-runtime/provider-clients";
import { AppText as Text } from "./ui/AppText";
import { cn } from "../lib/cn";

// Plain initials identify providers without bundling third-party trademark artwork.
export function ProviderIcon(props: {
  readonly provider: string | null | undefined;
  readonly iconUrl?: string | null | undefined;
  readonly size?: number;
}) {
  const size = props.size ?? 16;
  const label = getProviderClient(props.provider)?.label ?? props.provider ?? "?";
  return (
    <Text
      className="text-center font-medium text-foreground"
      style={{ width: size, height: size, fontSize: size * 0.7, lineHeight: size }}
    >
      {label.slice(0, 1).toUpperCase()}
    </Text>
  );
}

/** Local ACP agents share one fallback glyph, so a badge alone cannot tell instances apart. */
export function providerInstanceNameLabel(props: {
  readonly provider: string | null | undefined;
  readonly iconUrl?: string | null | undefined;
  readonly displayName: string;
  readonly showBadge: boolean;
}): string | null {
  return props.showBadge &&
    props.provider === "acpRegistry" &&
    resolveOfficialAcpRegistryIconUrl(props.iconUrl) === null
    ? props.displayName
    : null;
}

export function ProviderInstanceIcon(props: {
  readonly iconUrl?: string | null;
  readonly provider: string | null | undefined;
  readonly size?: number;
  readonly displayName: string;
  readonly accentColor?: string;
  readonly showBadge?: boolean;
  readonly surfaceColor?: string;
}) {
  const accentColor = normalizeProviderAccentColor(props.accentColor);
  return (
    <View style={{ position: "relative" }}>
      <View style={{ opacity: 0.6 }}>
        <ProviderIcon iconUrl={props.iconUrl} provider={props.provider} size={props.size} />
      </View>
      {props.showBadge ? (
        // An absolute badge alone is capped at icon width and clips initials.
        <View
          pointerEvents="none"
          style={{ position: "absolute", right: -3, bottom: -3, width: 32, alignItems: "flex-end" }}
        >
          <View
            className={cn(!accentColor && "bg-card", !props.surfaceColor && "border-screen")}
            style={{
              height: 12,
              minWidth: 12,
              paddingHorizontal: 2,
              borderRadius: 999,
              borderWidth: 1,
              ...(props.surfaceColor ? { borderColor: props.surfaceColor } : {}),
              // An undefined inline key still overrides the className color when styles merge.
              ...(accentColor ? { backgroundColor: accentColor } : {}),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              className={accentColor ? undefined : "text-foreground-muted"}
              style={{
                fontSize: 7,
                fontWeight: "600",
                lineHeight: 9,
                ...(accentColor ? { color: providerAccentForegroundColor(accentColor) } : {}),
              }}
            >
              {providerInstanceInitials(props.displayName)}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
