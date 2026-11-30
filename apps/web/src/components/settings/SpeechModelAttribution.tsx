import type { EnvironmentSpeechModel } from "@t3tools/contracts";

/** The pinned model card names the original creator and the converter's applicable terms. */
export function SpeechModelAttribution({ model }: { readonly model: EnvironmentSpeechModel }) {
  if (!model.sourceUrl || !model.license) return null;
  return (
    <p className="mt-1 break-all text-xs text-muted-foreground">
      <a href={model.sourceUrl} target="_blank" rel="noreferrer" className="underline">
        {model.id}
      </a>
      {" · "}
      {model.license}
    </p>
  );
}
