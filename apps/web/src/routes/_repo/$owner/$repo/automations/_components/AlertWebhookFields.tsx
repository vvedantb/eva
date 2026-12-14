import { useId, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import {
  Button,
  CrossfadeIcon,
  Input,
  SettingsField,
  toast,
} from "@vvedantb/ui";
import { IconCheck, IconCopy } from "@tabler/icons-react";

/**
 * Setup for an "Axiom alerts to tasks" install: one webhook link, with its
 * secret inside, to paste into an Axiom custom webhook notifier. Only the
 * secret's hash is stored, so a new link is shown here once.
 */
export function AlertWebhookFields({
  automationId,
}: {
  automationId: Id<"automations">;
}) {
  const webhook = useQuery(api.automations.getAlertWebhook, {
    id: automationId,
  });
  const rotate = useMutation(api.automations.rotateAlertSecret);
  const [freshLink, setFreshLink] = useState<string | null>(null);

  if (webhook === undefined || webhook === null) return null;

  if (freshLink !== null) {
    return (
      <CopyField
        label="Webhook link"
        value={freshLink}
        description="In Axiom, create a Custom webhook notifier with this link and the default template, then attach it to your monitors. Copy it now: Eva shows it only once."
      />
    );
  }

  return (
    <SettingsField
      label="Webhook link"
      description={
        !webhook.available
          ? "Not available: the backend site URL is not set."
          : webhook.hasLink
            ? "A link is set. A new one replaces it, and the old one stops working at once."
            : "Create a link, then paste it into a Custom webhook notifier in Axiom."
      }
    >
      <div>
        <Button
          size="sm"
          variant="secondary"
          disabled={!webhook.available}
          onClick={() => {
            void rotate({ id: automationId })
              .then(setFreshLink)
              .catch(() => toast.error("Couldn't create a link"));
          }}
        >
          {webhook.hasLink ? "Replace link" : "Create link"}
        </Button>
      </div>
    </SettingsField>
  );
}

function CopyField({
  label,
  value,
  description,
}: {
  label: string;
  value: string;
  description: string;
}) {
  const fieldId = useId();
  const [copied, setCopied] = useState(false);
  return (
    <SettingsField label={label} htmlFor={fieldId} description={description}>
      <div className="flex items-center gap-2">
        <Input
          id={fieldId}
          readOnly
          value={value}
          className="font-mono text-xs"
          onFocus={(e) => e.target.select()}
        />
        <Button
          shape="rounded"
          size="icon-sm"
          variant="ghost"
          className="hit-target"
          title={copied ? "Copied!" : `Copy ${label.toLowerCase()}`}
          aria-label={`Copy ${label.toLowerCase()}`}
          onClick={() => {
            void navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <CrossfadeIcon
            show={copied}
            trueKey="copied"
            falseKey="copy"
            className="relative flex size-3.5 items-center justify-center"
            whenTrue={<IconCheck size={14} className="text-primary" />}
            whenFalse={<IconCopy size={14} />}
          />
        </Button>
      </div>
    </SettingsField>
  );
}
