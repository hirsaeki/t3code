import {
  AuthProvidersManageScope,
  isManagedSettingPath,
  type EnvironmentId,
  type ProviderDriverKind,
} from "@t3tools/contracts";
import {
  PROVIDER_AUTOMATION_NOTICE,
  providerAutomationDetail,
} from "@t3tools/client-runtime/provider-automation-copy";
import { useGT, useMessages } from "gt-react";

import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { useManagedPolicy } from "../../state/managedPolicy";
import { useEnvironmentScope } from "../../state/session";
import { Switch } from "../ui/switch";
import { SettingsRow, SettingsSection } from "./settingsLayout";

export function ProviderAutomationSettings({
  environmentId,
  driver,
  readOnly,
}: {
  readonly environmentId: EnvironmentId;
  readonly driver: ProviderDriverKind;
  readonly readOnly: boolean;
}) {
  const gt = useGT();
  const messages = useMessages();
  const settings = useEnvironmentSettings(environmentId);
  const update = useUpdateEnvironmentSettings(environmentId);
  const policy = useManagedPolicy(environmentId);
  const canManage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const managed = isManagedSettingPath(policy, "providerAutomationRelaxed")
    ? gt("Managed by {organization}.", { organization: policy?.organization ?? "" })
    : undefined;
  const disabled = readOnly || !canManage || managed !== undefined;

  return (
    <SettingsSection title={gt("Automation policy")} variant="plain">
      <SettingsRow
        title={gt("Relax precautionary restrictions")}
        description={providerAutomationDetail(driver, messages)}
        managed={managed}
        control={
          <Switch
            aria-label={gt("Relax precautionary restrictions")}
            checked={settings.providerAutomationRelaxed[driver] === true}
            disabled={disabled}
            onCheckedChange={(value) => {
              if (!disabled) update({ providerAutomationRelaxed: { [driver]: Boolean(value) } });
            }}
          />
        }
      >
        <p className="text-xs leading-relaxed text-muted-foreground">
          {messages(PROVIDER_AUTOMATION_NOTICE)}
        </p>
      </SettingsRow>
    </SettingsSection>
  );
}
