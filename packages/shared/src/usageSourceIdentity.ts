import { sha256 } from "@noble/hashes/sha2";
import type { UsageSourceFingerprint } from "@t3tools/contracts";
import * as Hex from "effect/encoding/Hex";

/** Legacy wire field names remain readable by older clients, but contain opaque identifiers. */
export function opaqueUsageIdentifier(value: string): string {
  return /^sha256:[a-f0-9]{64}$/.test(value)
    ? value
    : `sha256:${Hex.encode(sha256(new TextEncoder().encode(value)))}`;
}

export function opaqueUsageFingerprint(
  fingerprint: UsageSourceFingerprint,
): UsageSourceFingerprint {
  return {
    ...fingerprint,
    hostId: opaqueUsageIdentifier(fingerprint.hostId),
    resolvedHomePath: opaqueUsageIdentifier(fingerprint.resolvedHomePath),
    volumeId: opaqueUsageIdentifier(fingerprint.volumeId),
  };
}
