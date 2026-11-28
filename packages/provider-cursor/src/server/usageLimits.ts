import { makeUnavailableUsageLimits } from "@t3tools/provider-core/server/usageLimits";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

// Account billing endpoints are private; native session usage remains available separately.
export const readCursorUsageLimits = Effect.fn("readCursorUsageLimits")(function* () {
  return makeUnavailableUsageLimits({
    checkedAt: DateTime.formatIso(yield* DateTime.now),
    reason: "unsupported",
    message:
      "Cursor account usage is unavailable here. Check your native account dashboard at https://cursor.com/dashboard",
  });
});
