import { Button, CrossfadeIcon } from "@vvedantb/ui";
import { IconCheck, IconCopy, IconEye, IconEyeOff } from "@tabler/icons-react";
import type { useEnvReveal } from "./_utils/useEnvReveal";

/** The masked or revealed value of one env var, with Reveal and Copy buttons. */
export function EnvValueControls({
  envKey,
  maskedValue,
  reveal,
}: {
  envKey: string;
  maskedValue?: string;
  reveal: ReturnType<typeof useEnvReveal>;
}) {
  const shown = reveal.visibleValue(envKey);
  return (
    <div className="flex items-start gap-2">
      <pre className="max-h-24 min-w-0 flex-1 overflow-auto scroll-fade-end rounded-control bg-surface-secondary px-2 py-1.5 font-mono text-xs break-all whitespace-pre-wrap">
        {shown ?? maskedValue ?? "••••••••"}
      </pre>
      <Button
        shape="rounded"
        size="icon-sm"
        variant="ghost"
        onClick={() => void reveal.toggle(envKey)}
        disabled={reveal.loading(envKey)}
        title={shown !== undefined ? "Hide value" : "Reveal value"}
      >
        <CrossfadeIcon
          show={shown !== undefined}
          trueKey="hide"
          falseKey="reveal"
          className="relative flex size-3.5 items-center justify-center"
          whenTrue={<IconEyeOff size={14} />}
          whenFalse={<IconEye size={14} />}
        />
      </Button>
      <Button
        shape="rounded"
        size="icon-sm"
        variant="ghost"
        onClick={() => void reveal.copy(envKey)}
        title={reveal.copiedKey === envKey ? "Copied!" : "Copy value"}
      >
        <CrossfadeIcon
          show={reveal.copiedKey === envKey}
          trueKey="copied"
          falseKey="copy"
          className="relative flex size-3.5 items-center justify-center"
          whenTrue={<IconCheck size={14} className="text-primary" />}
          whenFalse={<IconCopy size={14} />}
        />
      </Button>
    </div>
  );
}
