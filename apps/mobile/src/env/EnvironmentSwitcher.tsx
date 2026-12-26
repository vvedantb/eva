import { Button } from "@vvedantb/native-ui/button";
import { SettingsSection } from "@vvedantb/native-ui/layout";
import { ConfirmDialog, SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { reloadAppAsync } from "expo";
import { useState } from "react";
import { switchProfile, useEnvState } from "@/env/envStore";
import { DEFAULT_PROFILE_ID, type EnvProfile, type ProfileId, PROFILES } from "@/env/profile";
import { clearAppBadge, forgetNotificationTap } from "@/push/push";

async function switchEnvironment(next: ProfileId) {
  try {
    // Both belong to the environment being left.
    forgetNotificationTap();
    await clearAppBadge();
    await switchProfile(next);
    // A remount is not enough: web keeps Clerk on `window.Clerk`, and on native
    // the old instance's refresh timer writes into the new token cache.
    await reloadAppAsync();
  } catch {
    toast.error("Couldn't switch environment");
  }
}

export function EnvironmentSection({ onBeforeSwitch }: { onBeforeSwitch: () => void }) {
  const env = useEnvState();
  const [target, setTarget] = useState<EnvProfile | null>(null);
  if (env.kind === "loading") return null;
  return (
    <>
      <SettingsSection title="Environment" bodyVariant="list">
        {Object.values(PROFILES).map((profile) => (
          <SheetRow
            key={profile.id}
            title={profile.label}
            detail={profile.id === "personal" ? new URL(profile.webUrl).host : undefined}
            active={profile.id === env.profile.id}
            disabled={env.kind === "switching"}
            onPress={() => {
              if (profile.id !== env.profile.id) setTarget(profile);
            }}
          />
        ))}
      </SettingsSection>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title={`Switch to ${target?.label ?? ""}?`}
        description="You stay signed in here."
        confirmLabel="Switch"
        onConfirm={() => {
          if (!target) return;
          onBeforeSwitch();
          void switchEnvironment(target.id);
        }}
      />
    </>
  );
}

/**
 * The way out for screens that cannot reach Settings (signed out, or the app
 * did not start). Renders nothing in the default environment.
 */
export function BackToDefaultEnvironment({
  onBeforeSwitch,
  onSwitched,
}: {
  onBeforeSwitch?: () => void;
  onSwitched?: () => void;
}) {
  const env = useEnvState();
  if (env.kind === "loading" || env.profile.id === DEFAULT_PROFILE_ID) return null;
  return (
    <Button
      variant="link"
      size="sm"
      fullWidth={false}
      disabled={env.kind === "switching"}
      onPress={() => {
        onBeforeSwitch?.();
        void switchEnvironment(DEFAULT_PROFILE_ID).then(onSwitched);
      }}
    >
      {`Switch to ${PROFILES[DEFAULT_PROFILE_ID].label}`}
    </Button>
  );
}
