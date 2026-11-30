import { useAtomValue } from "@effect/atom-react";
import {
  AuthAccessWriteScope,
  AuthSettingsWriteScope,
  isManagedSettingPath,
  requiredScopesForServerSettingsPatch,
  type EnvironmentId,
  type RuntimeMode,
  type ServerConfig,
  type ServerSettingsPatch,
} from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react";
import { useRef, useState } from "react";

import { serverEnvironment } from "../../state/server";
import { environmentSession, readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import {
  runtimeModeConfig,
  runtimeModeDenial,
  runtimeModeOptions,
} from "../chat/runtimeModeConfig";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Radio, RadioGroup } from "../ui/radio-group";
import { toastManager } from "../ui/toast";

/** Keep the existing host defaults unless the user explicitly chooses something else. */
export function useWelcomePermissions(environmentId: EnvironmentId, config: ServerConfig | null) {
  const gt = useGT();
  const canWriteSettings = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canWriteAccess = useEnvironmentScope(environmentId, AuthAccessWriteScope);
  const session = useAtomValue(environmentSession.sessionStateAtom(environmentId));
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const [modeChoice, setModeChoice] = useState<RuntimeMode | null>(null);
  const [approvalChoice, setApprovalChoice] = useState<boolean | null>(null);
  const [confirmation, setConfirmation] = useState<{
    mode: RuntimeMode | undefined;
    approval: boolean | undefined;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const currentMode = config?.settings.defaultRuntimeMode;
  const currentApproval = config?.settings.requireConnectDeviceApproval;
  const policy = config?.managedPolicy;
  const canEditMode =
    canWriteSettings &&
    currentMode !== undefined &&
    !isManagedSettingPath(policy, "defaultRuntimeMode");
  const canEditApproval =
    canWriteAccess &&
    currentApproval !== undefined &&
    !isManagedSettingPath(policy, "requireConnectDeviceApproval");
  // Once the server echoes a choice, follow live settings again instead of keeping a stale draft.
  if (modeChoice !== null && modeChoice === currentMode) setModeChoice(null);
  if (approvalChoice !== null && approvalChoice === currentApproval) setApprovalChoice(null);
  const mode = (canEditMode ? modeChoice : null) ?? currentMode;
  const approval = (canEditApproval ? approvalChoice : null) ?? currentApproval;
  const confirmed =
    confirmation !== null && confirmation.mode === mode && confirmation.approval === approval;
  const needsConfirmation = canEditMode || canEditApproval;
  const waiting =
    session._tag === "Initial" ||
    (canWriteSettings && currentMode === undefined) ||
    (canWriteAccess && currentApproval === undefined);
  const ready = !waiting && (!needsConfirmation || confirmed) && !saving;

  const confirm = async () => {
    if (savingRef.current || waiting || !needsConfirmation) return;
    const patch: ServerSettingsPatch = {
      ...(canEditMode && mode !== undefined && mode !== currentMode
        ? { defaultRuntimeMode: mode }
        : {}),
      ...(canEditApproval && approval !== undefined && approval !== currentApproval
        ? { requireConnectDeviceApproval: approval }
        : {}),
    };
    if (Object.keys(patch).length === 0) {
      setConfirmation({ mode, approval });
      return;
    }
    const failed = () =>
      toastManager.add({
        type: "error",
        title: gt("Setting not saved"),
        description: gt("Your settings could not be saved. Try again."),
      });
    if (
      !requiredScopesForServerSettingsPatch(patch).every((scope) =>
        readEnvironmentScope(environmentId, scope),
      )
    ) {
      failed();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await updateSettings({ environmentId, input: { patch } });
      if (
        result._tag === "Success" &&
        (mode === undefined || result.value.defaultRuntimeMode === mode) &&
        (approval === undefined || result.value.requireConnectDeviceApproval === approval)
      ) {
        setConfirmation({ mode, approval });
      } else {
        failed();
      }
    } catch {
      failed();
    }
    savingRef.current = false;
    setSaving(false);
  };

  return {
    mode,
    approval,
    policy,
    canEditMode,
    canEditApproval,
    needsConfirmation,
    confirmed,
    ready,
    waiting,
    visible: waiting || mode !== undefined || approval !== undefined,
    saving,
    confirm,
    setMode: (value: RuntimeMode) => {
      setModeChoice(value);
      setConfirmation(null);
    },
    setApproval: (value: boolean) => {
      setApprovalChoice(value);
      setConfirmation(null);
    },
  };
}

export function WelcomePermissions({
  permissions,
  disabled,
}: {
  readonly permissions: ReturnType<typeof useWelcomePermissions>;
  readonly disabled: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const { mode, approval, policy, canEditMode, canEditApproval, confirmed, saving, waiting } =
    permissions;
  return (
    <fieldset disabled={disabled || saving || waiting} className="space-y-4">
      {waiting ? (
        <p className="text-sm text-muted-foreground">{gt("Waiting for permissions…")}</p>
      ) : null}
      {mode !== undefined ? (
        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">
            {gt("Default permissions for new threads")}
          </p>
          <RadioGroup
            value={mode}
            aria-label={gt("Default permissions")}
            onValueChange={(value) => {
              if (runtimeModeOptions.includes(value as RuntimeMode)) {
                permissions.setMode(value as RuntimeMode);
              }
            }}
          >
            {runtimeModeOptions.map((option) => (
              <label key={option} className="flex items-start gap-2 text-sm">
                <Radio
                  value={option}
                  disabled={!canEditMode || runtimeModeDenial(policy, option, m) !== undefined}
                  className="mt-0.5"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-foreground">
                    {m(runtimeModeConfig[option].label)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {m(runtimeModeConfig[option].description)}
                  </span>
                </span>
              </label>
            ))}
          </RadioGroup>
        </div>
      ) : null}
      {approval !== undefined ? (
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={approval}
            disabled={!canEditApproval}
            onCheckedChange={(value) => permissions.setApproval(value === true)}
            className="mt-0.5"
          />
          <span className="min-w-0">
            <span className="block font-medium text-foreground">
              {gt("Require approval for new devices")}
            </span>
            <span className="block text-xs text-muted-foreground">
              {gt(
                "Without approval, any device signed in to your T3 Connect account can open this computer when it is linked.",
              )}
            </span>
          </span>
        </label>
      ) : null}
      {permissions.needsConfirmation ? (
        <Button
          variant="outline"
          size="sm"
          disabled={confirmed || saving || waiting}
          onClick={() => void permissions.confirm()}
        >
          {saving
            ? gt("Saving…")
            : confirmed
              ? gt("Permissions confirmed")
              : gt("Confirm permissions")}
        </Button>
      ) : null}
    </fieldset>
  );
}
