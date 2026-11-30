import type { OpenCodeClient } from "@opencode/client/effect";
import type { Integration } from "@opencode/schema/integration";
import type { Model } from "@opencode/schema/model";
import type { Provider } from "@opencode/schema/provider";
import type { ServerProviderAuth } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as OpenCodeRuntime from "./OpenCodeRuntime.ts";
import { openCodePrice, type OpenCode2Model } from "./status.ts";

// Cold catalogs take seconds; model reads already retry empty catalogs.
const PROVIDER_NAME_TIMEOUT = "3 seconds";

const locationOf = (directory: string | undefined) =>
  directory === undefined ? {} : { location: { directory } };

const listProviders = (client: OpenCodeClient, directory: string | undefined) =>
  client.provider.list(locationOf(directory)).pipe(
    Effect.timeout(PROVIDER_NAME_TIMEOUT),
    Effect.map((list) => list.data),
  );

const hasAuthHeaders = (headers: Readonly<Record<string, string>> | undefined): boolean =>
  Object.keys(headers ?? {}).some((name) =>
    /^(authorization|proxy-authorization|x-api-key|api-key|x-goog-api-key|x-auth-token)$/.test(
      name.trim().toLowerCase(),
    ),
  );

/** Uses the pinned runtime's active-first metadata; never reads stored credential values. */
function modelExecutionAuth(
  model: Model.Info,
  provider: Provider.Info | undefined,
  integrations: ReadonlyArray<Integration.Info> | undefined,
): ServerProviderAuth {
  const unknown: ServerProviderAuth = { status: "unknown" };
  if (provider === undefined || integrations === undefined) return unknown;
  const runtime = model.package ?? provider.package;
  if (!runtime.startsWith("@opencode/ai/providers/")) return unknown;

  // A variant can change the route after this catalog read. Without the selected
  // variant, its model must not advertise another variant's authentication.
  if (
    hasAuthHeaders(provider.headers) ||
    hasAuthHeaders(model.headers) ||
    model.variants.some(
      (variant) =>
        hasAuthHeaders(variant.headers) ||
        ["baseURL", "apiKey", "accessToken", "authToken"].some(
          (key) => variant.settings?.[key] !== undefined,
        ),
    )
  ) {
    return unknown;
  }

  const integrationID = provider.integrationID ?? model.providerID;
  // OpenCode 2.0.28 Integration.connection.active uses this same first entry.
  const connection = integrations.find((integration) => integration.id === integrationID)
    ?.connections[0];
  if (connection?.status?.status === "needs_auth") return { status: "unauthenticated" };
  if (connection?.type === "credential" && connection.method === "oauth") {
    return { status: "authenticated", type: "oauth" };
  }
  if (
    connection?.type === "env" ||
    (connection?.type === "credential" && connection.method === "key")
  ) {
    return { status: "authenticated", type: "api_key" };
  }
  if (connection !== undefined) return unknown;

  const settings = { ...provider.settings, ...model.settings };
  const endpoint = settings.baseURL;
  if (
    ["ollama", "lmstudio", "vllm"].includes(model.providerID) &&
    runtime === "@opencode/ai/providers/openai-compatible" &&
    typeof endpoint === "string" &&
    URL.canParse(endpoint)
  ) {
    const url = new URL(endpoint);
    if (
      ["http:", "https:"].includes(url.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    ) {
      return { status: "authenticated", type: "local" };
    }
  }
  // Native runtime settings apply only when an active integration does not
  // override them. A configured key alongside OAuth is not API authentication.
  return typeof settings.apiKey === "string" && settings.apiKey.trim().length > 0
    ? { status: "authenticated", type: "api_key" }
    : unknown;
}

const readCatalog = <E>(
  client: OpenCodeClient,
  directory: string | undefined,
  providers: Effect.Effect<ReadonlyArray<Provider.Info>, E>,
): Effect.Effect<ReadonlyArray<OpenCode2Model>, OpenCodeRuntime.OpenCodeRuntimeError> =>
  Effect.all(
    {
      // Callers bound the read: a busy host can hold it past OpenCode's own activation wait.
      models: client.model.list(locationOf(directory)).pipe(Effect.map((list) => list.data)),
      providers,
      integrations: client.integration.list(locationOf(directory)).pipe(
        Effect.timeout(PROVIDER_NAME_TIMEOUT),
        Effect.map((list) => list.data),
        Effect.orElseSucceed(() => undefined),
      ),
    },
    { concurrency: "unbounded" },
  ).pipe(
    Effect.map(({ models, providers, integrations }) => {
      const byProvider = new Map(providers.map((provider) => [provider.id, provider]));
      return models.map((model) => {
        const provider = byProvider.get(model.providerID);
        const providerName = provider?.name;
        const baseCost = model.cost.find((cost) => cost.tier === undefined);
        return {
          providerID: model.providerID,
          id: model.id,
          name: model.name,
          executionAuth: modelExecutionAuth(model, provider, integrations),
          ...(providerName ? { providerName } : {}),
          variants: model.variants.map((variant) => ({ id: variant.id })),
          family: model.family,
          released: model.time.released,
          deprecated: model.status === "deprecated",
          ...(baseCost ? { price: openCodePrice(baseCost) } : {}),
        };
      });
    }),
    Effect.mapError(
      (cause) =>
        new OpenCodeRuntime.OpenCodeRuntimeError({
          operation: "model.list",
          detail: "The OpenCode server could not list its models.",
          cause,
        }),
    ),
  );

/** Provider names are optional decoration; bound their read so models cannot stall. */
export const loadOpenCode2Catalog = (client: OpenCodeClient, directory: string | undefined) =>
  readCatalog(
    client,
    directory,
    listProviders(client, directory).pipe(Effect.orElseSucceed(() => [])),
  );

/** Missing provider names would relabel every model, so a read nothing settles needs them. */
export const loadOpenCode2DirectoryCatalog = Effect.fn(
  "OpenCodeRuntime.loadOpenCode2DirectoryCatalog",
)((client: OpenCodeClient, directory: string | undefined) =>
  readCatalog(client, directory, listProviders(client, directory)),
);
