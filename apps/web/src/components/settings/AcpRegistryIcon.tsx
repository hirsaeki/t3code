import {
  resolveOfficialAcpRegistryIconUrl,
  officialAcpRegistryIconUrlForAgentId,
} from "@t3tools/contracts";

import { cn } from "../../lib/utils";
import { ACPRegistryIcon } from "../Icons";

export { officialAcpRegistryIconUrlForAgentId, resolveOfficialAcpRegistryIconUrl };

/** Registry metadata alone does not establish redistribution or trademark permission. */
export function AcpRegistryAgentIcon(props: {
  readonly icon: string | null;
  readonly className?: string;
  readonly fallbackClassName?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground",
        props.className,
      )}
    >
      <ACPRegistryIcon className={cn("size-5", props.fallbackClassName)} />
    </span>
  );
}
