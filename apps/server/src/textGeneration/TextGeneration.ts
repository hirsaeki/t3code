import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { ModelSelection, ProjectId, ProviderInstanceId } from "@t3tools/contracts";
import {
  ProviderDriverKind,
  providerExecutionDenial,
  isProviderTextGenerationCapable,
  resolveTextGenerationSelectionEnabled,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { exhaustedUsageWindow } from "@t3tools/shared/usageLimits";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import {
  resolveReviewGuideModelSelection,
  resolveSourceControlWriterModelSelection,
  resolveSpeechPostProcessingModelSelection,
} from "@t3tools/shared/serverSettings";
import * as ServerSettings from "../serverSettings.ts";
import type { ProviderTextGeneration } from "@t3tools/provider-core/server/textGeneration";
import { TextGenerationError } from "@t3tools/contracts";

import * as ProviderInstallationGate from "../provider/ProviderInstallationGate.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import type {
  ProviderInstance,
  ProviderWorkspaceSnapshot,
} from "@t3tools/provider-core/server/driver";
import * as SourceControlProviderRegistry from "../sourceControl/SourceControlProviderRegistry.ts";
import * as ThreadTitleLinks from "./ThreadTitleLinks.ts";
import * as TextGenerators from "./TextGenerators.ts";
import * as TextGenerationOperations from "@t3tools/provider-core/server/textGenerationOperations";
import { sanitizeThreadTitle } from "@t3tools/provider-core/server/textGenerationUtils";
import { disallowedDriverReason } from "../policy/managedProviders.ts";

export type {
  BranchNameGenerationInput,
  BranchNameGenerationResult,
  CommitMessageGenerationInput,
  CommitMessageGenerationResult,
  PrContentGenerationInput,
  PrContentGenerationResult,
  ReviewGuideGenerationInput,
  ReviewGuideGenerationResult,
  ThreadTitleGenerationInput,
  ThreadTitleGenerationResult,
  TranscriptionPostProcessingInput,
  TranscriptionPostProcessingResult,
} from "@t3tools/provider-core/server/textGeneration";

export class TextGeneration extends Context.Service<TextGeneration, ProviderTextGeneration>()(
  "t3/textGeneration/TextGeneration",
) {}

type TextGenerationOp =
  | "generateCommitMessage"
  | "generatePrContent"
  | "generateBranchName"
  | "generateThreadTitle"
  | "generateReviewGuide"
  | "generateTranscriptionPostProcessing";

const resolveInstance = (
  registry: ProviderInstanceRegistry.ProviderInstanceRegistry["Service"],
  operation: TextGenerationOp,
  instanceId: ProviderInstanceId,
): Effect.Effect<ProviderInstance["textGeneration"], TextGenerationError> =>
  registry.getInstance(instanceId).pipe(
    Effect.flatMap((instance) =>
      instance
        ? Effect.succeed(instance.textGeneration)
        : Effect.fail(
            new TextGenerationError({
              operation,
              detail: `No provider instance registered for id '${instanceId}'.`,
            }),
          ),
    ),
  );

/** @public */
export const make = Effect.gen(function* () {
  const registry = yield* ProviderInstanceRegistry.ProviderInstanceRegistry;
  const sourceControl = yield* SourceControlProviderRegistry.SourceControlProviderRegistry;
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const installationGate = yield* ProviderInstallationGate.ProviderInstallationGate;
  const textGenerators = yield* TextGenerators.TextGenerators;
  const generate = Effect.fn("TextGeneration.generate")(function* <A>(
    operation: TextGenerationOp,
    selection: ModelSelection,
    projectId: ProjectId | null | undefined,
    cwd: string,
    invoke: (
      service: ProviderTextGeneration,
      modelSelection: ModelSelection,
    ) => Effect.Effect<A, TextGenerationError>,
  ) {
    const settings = yield* serverSettings.getSettings.pipe(
      Effect.mapError(
        (cause) =>
          new TextGenerationError({ operation, detail: "Could not read helper settings.", cause }),
      ),
    );
    if (!settings.helperTextGenerationEnabled) {
      return yield* new TextGenerationError({
        operation,
        detail:
          "AI text helpers are off. Enable them in Settings → Threads after choosing their provider and reviewing usage charges.",
      });
    }
    const blockedReason = disallowedDriverReason(
      serverSettings.managedPolicy,
      settings.providerInstances[selection.instanceId]?.driver ??
        ProviderDriverKind.make(selection.instanceId),
    );
    if (blockedReason !== undefined) {
      return yield* new TextGenerationError({ operation, detail: blockedReason });
    }
    if (!resolveTextGenerationSelectionEnabled(settings, projectId ?? null, selection.instanceId)) {
      return yield* new TextGenerationError({
        operation,
        detail:
          "The selected helper provider is disabled for this project. Choose an enabled provider explicitly in Settings.",
      });
    }
    const textGenerator = yield* textGenerators.runner(selection.instanceId);
    // Review guides need an agent that can inspect the checkout.
    const textGeneratorCannotRun =
      textGenerator !== undefined && operation === "generateReviewGuide";
    if (textGenerator !== undefined && !textGeneratorCannotRun) {
      return yield* invoke(
        TextGenerationOperations.fromRunner("TextGenerator", textGenerator),
        selection,
      );
    }
    const snapshots = yield* registry.listInstances.pipe(
      Effect.flatMap((instances) =>
        Effect.forEach(instances, (instance) => instance.snapshot.getSnapshot),
      ),
    );
    const now = DateTime.toEpochMillis(yield* DateTime.now);
    const selected = snapshots.find((provider) => provider.instanceId === selection.instanceId);
    const selectedDisabled = selected?.enabled === false;
    if (!selectedDisabled && exhaustedUsageWindow(selected, now, selection.model)) {
      return yield* new TextGenerationError({
        operation,
        detail:
          "The selected provider has reached its usage limit. Wait for the limit to reset or explicitly choose another account or API provider.",
      });
    }
    // Only a failed probe counts: a pending one is also not installed yet.
    const unusable =
      textGeneratorCannotRun ||
      selectedDisabled ||
      (selected?.enabled === true &&
        (!isProviderTextGenerationCapable(selected) ||
          selected.models.find((model) => model.slug === selection.model)
            ?.supportsTextGeneration === false ||
          (selected.status === "error" &&
            (!selected.installed || selected.auth.status === "unauthenticated"))));
    if (unusable) {
      return yield* new TextGenerationError({
        operation,
        detail:
          "The selected helper provider cannot run this request. Choose a suitable provider explicitly in Settings; helper requests never switch accounts automatically.",
      });
    }
    // Bind this helper attempt before it can wait for installation or credentials.
    // The existing helper setting is the owner's consent; a later account is never substituted.
    const checkExecution = Effect.fn("TextGeneration.checkExecution")(
      function* (
        expected: { readonly managed: boolean; readonly identity: string | undefined } | undefined,
      ) {
        const current = yield* serverSettings.getSettings;
        const instance = yield* registry.getInstance(selection.instanceId);
        if (
          !instance?.enabled ||
          !current.helperTextGenerationEnabled ||
          !resolveTextGenerationSelectionEnabled(current, projectId ?? null, selection.instanceId)
        ) {
          return yield* new TextGenerationError({
            operation,
            detail: "The selected helper or its owner consent is no longer enabled.",
          });
        }
        const managed = disallowedDriverReason(serverSettings.managedPolicy, instance.driverKind);
        if (managed !== undefined)
          return yield* new TextGenerationError({ operation, detail: managed });
        if (instance.auth?.isChangingCredentials && (yield* instance.auth.isChangingCredentials)) {
          return yield* new TextGenerationError({
            operation,
            detail: "The selected helper's sign-in is changing. Retry after it finishes.",
          });
        }
        const snapshot: ProviderWorkspaceSnapshot = yield* instance.driverKind === "opencode" &&
        instance.snapshotForCwd
          ? instance.snapshotForCwd(cwd)
          : instance.snapshot.refresh;
        if (snapshot.workspaceModelsPending) {
          return yield* new TextGenerationError({
            operation,
            detail: "The helper model's effective workspace authentication could not be verified.",
          });
        }
        if (snapshot.auth.subscriptionSharing === true) {
          const effective = resolveProjectSettings(current, projectId ?? null).settings;
          const configured =
            operation === "generateReviewGuide"
              ? resolveReviewGuideModelSelection(effective, undefined, projectId ?? null)
              : operation === "generateTranscriptionPostProcessing"
                ? resolveSpeechPostProcessingModelSelection(effective)
                : operation === "generateThreadTitle"
                  ? effective.textGenerationModelSelection
                  : resolveSourceControlWriterModelSelection(
                      effective,
                      undefined,
                      projectId ?? null,
                    );
          if (configured.instanceId !== selection.instanceId) {
            return yield* new TextGenerationError({
              operation,
              detail:
                "This managed account is no longer the configured destination for this helper. Review the helper selection and submit a new request.",
            });
          }
        }
        const models = snapshot.workspaceModels
          ? [...snapshot.workspaceModels, ...snapshot.models]
          : snapshot.models;
        const denial = providerExecutionDenial({
          provider: snapshot,
          origin: "helper",
          helperConsent: current.helperTextGenerationEnabled,
          relaxed: current.providerAutomationRelaxed[instance.driverKind] === true,
          model: models.find((model) => model.slug === selection.model),
        });
        if (denial !== undefined)
          return yield* new TextGenerationError({ operation, detail: denial });
        if (
          expected !== undefined &&
          (expected.managed !== (snapshot.auth.subscriptionSharing === true) ||
            expected.identity !== snapshot.auth.executionIdentity)
        ) {
          return yield* new TextGenerationError({
            operation,
            detail:
              "The helper account changed while this request was waiting. Review the selected account and submit a new request.",
          });
        }
        return {
          managed: snapshot.auth.subscriptionSharing === true,
          identity: snapshot.auth.executionIdentity,
        };
      },
      Effect.mapError((cause) =>
        cause._tag === "TextGenerationError"
          ? cause
          : new TextGenerationError({
              operation,
              detail: "Could not verify the selected helper's execution authorization.",
              cause,
            }),
      ),
    );
    const identity = yield* checkExecution(undefined);
    return yield* installationGate.execute(
      selection.instanceId,
      Effect.gen(function* () {
        yield* checkExecution(identity);
        const service = yield* resolveInstance(registry, operation, selection.instanceId);
        return yield* invoke(service, selection);
      }),
    );
  });
  return TextGeneration.of({
    generateCommitMessage: Effect.fn("TextGeneration.generateCommitMessage")(function (input) {
      return generate(
        "generateCommitMessage",
        input.modelSelection,
        input.projectId,
        input.cwd,
        (service, modelSelection) => service.generateCommitMessage({ ...input, modelSelection }),
      );
    }),
    generatePrContent: Effect.fn("TextGeneration.generatePrContent")(function (input) {
      return generate(
        "generatePrContent",
        input.modelSelection,
        input.projectId,
        input.cwd,
        (service, modelSelection) => service.generatePrContent({ ...input, modelSelection }),
      );
    }),
    generateBranchName: Effect.fn("TextGeneration.generateBranchName")(function (input) {
      return generate(
        "generateBranchName",
        input.modelSelection,
        input.projectId,
        input.cwd,
        (service, modelSelection) => service.generateBranchName({ ...input, modelSelection }),
      );
    }),
    generateReviewGuide: Effect.fn("TextGeneration.generateReviewGuide")(function (input) {
      return generate(
        "generateReviewGuide",
        input.modelSelection,
        input.projectId,
        input.cwd,
        (service, modelSelection) => service.generateReviewGuide({ ...input, modelSelection }),
      );
    }),
    generateTranscriptionPostProcessing: Effect.fn(
      "TextGeneration.generateTranscriptionPostProcessing",
    )(function (input) {
      return generate(
        "generateTranscriptionPostProcessing",
        input.modelSelection,
        null,
        input.cwd,
        (service, modelSelection) =>
          service.generateTranscriptionPostProcessing({ ...input, modelSelection }),
      );
    }),
    generateThreadTitle: Effect.fn("TextGeneration.generateThreadTitle")(function* (input) {
      const settings = yield* serverSettings.getSettings.pipe(
        Effect.mapError(
          (cause) =>
            new TextGenerationError({
              operation: "generateThreadTitle",
              detail: "Could not read helper settings.",
              cause,
            }),
        ),
      );
      if (!settings.helperTextGenerationEnabled) {
        const firstLine = input.message
          .split(/\r?\n/u)
          .find(
            (line) =>
              line.trim() &&
              !/^(?:USER|ASSISTANT):$|^\[Earlier content truncated\]$/u.test(line.trim()),
          );
        return {
          title: sanitizeThreadTitle(firstLine ?? input.attachments?.[0]?.name ?? "New thread"),
        };
      }
      return yield* generate(
        "generateThreadTitle",
        input.modelSelection,
        input.projectId,
        input.cwd,
        (textGeneration, modelSelection) =>
          Effect.gen(function* () {
            const linkedContext =
              input.linkedContext ??
              (yield* ThreadTitleLinks.resolveThreadTitleLinks(input).pipe(
                Effect.provideService(
                  SourceControlProviderRegistry.SourceControlProviderRegistry,
                  sourceControl,
                ),
              ));
            return yield* textGeneration.generateThreadTitle({
              ...input,
              linkedContext,
              modelSelection,
            });
          }),
      );
    }),
  });
});

export const layer = Layer.effect(TextGeneration, make).pipe(
  Layer.provideMerge(TextGenerators.layer),
);
