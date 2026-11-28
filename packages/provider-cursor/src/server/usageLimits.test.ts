import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpClient from "effect/http/HttpClient";

import { readCursorUsageLimits } from "./usageLimits.ts";

it.effect(
  "leaves Cursor account billing to its dashboard without reading credentials or HTTP",
  () =>
    readCursorUsageLimits().pipe(
      Effect.provideService(
        FileSystem.FileSystem,
        FileSystem.makeNoop({
          readFileString: () => Effect.die("must not read native credentials"),
        }),
      ),
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make(() => Effect.die("must not request private billing")),
      ),
      Effect.tap((limits) =>
        Effect.sync(() => {
          expect(limits.windows).toEqual([]);
          expect(limits.unavailable?.reason).toBe("unsupported");
          expect(limits.unavailable?.message).toContain("https://cursor.com/dashboard");
        }),
      ),
    ),
);
