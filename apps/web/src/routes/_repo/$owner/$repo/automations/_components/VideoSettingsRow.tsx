import type { Doc } from "@eva/backend";
import { MAKE_VIDEO_DESCRIPTION } from "@eva/shared/automations";
import { Switch, SettingsToggleRow } from "@vvedantb/ui";

export function VideoSettingsRow({
  automation,
  commit,
}: {
  automation: Doc<"automations">;
  commit: (fields: { makeVideo: boolean }) => void;
}) {
  return (
    <SettingsToggleRow
      title="Make a video"
      description={MAKE_VIDEO_DESCRIPTION}
      action={
        <Switch
          checked={automation.makeVideo === true}
          onCheckedChange={(makeVideo) => commit({ makeVideo })}
          aria-label="Make a video"
        />
      }
    />
  );
}
