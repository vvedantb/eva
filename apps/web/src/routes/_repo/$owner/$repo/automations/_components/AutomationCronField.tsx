import { useState } from "react";
import { CronScheduleCard } from "@/lib/components/CronScheduleCard";

export function AutomationCronField({
  cronSchedule,
  onSave,
}: {
  cronSchedule: string;
  onSave: (cronSchedule: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <CronScheduleCard
      value={draft ?? cronSchedule}
      onChange={setDraft}
      onBlurCommit={(value) => {
        if (draft === null || value === cronSchedule) {
          setDraft(null);
          return;
        }
        void onSave(value).then(() =>
          setDraft((current) => (current === value ? null : current)),
        );
      }}
    />
  );
}
