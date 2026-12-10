import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { PLATFORM_SECTIONS, type PlatformSectionKey } from "@eva/shared/platformSections";
import { WELCOME_INTRO, WELCOME_STEPS } from "@eva/shared/welcomeSetup";
import {
  IconArrowRight,
  IconCode,
  IconFileText,
  IconLayoutKanban,
  IconMail,
  IconTerminal2,
  type IconProps,
} from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { SettingsSection } from "@vvedantb/native-ui/layout";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState, type ComponentType } from "react";
import { Pressable, Text, View } from "react-native";
import { AccentSwatches, AppearanceTiles } from "@/settings/AppearanceTiles";
import { RolePresetRows } from "@/settings/RolePresetRows";
import { SettingsSwitch } from "@/settings/SettingsSwitch";
import { IconEva } from "@vvedantb/native-ui/brand";
import { useScheme } from "@/ui/theme";

const STEPS = WELCOME_STEPS.filter((step) => step.key !== "typography");

const SECTION_ICONS: Record<PlatformSectionKey, ComponentType<IconProps>> = {
  projects: IconLayoutKanban,
  sessions: IconTerminal2,
  quickTasks: IconCode,
  documents: IconFileText,
};

/**
 * The web `WelcomeSetupDialog`, shown once to a new user after sign-in
 * (`auth.getOnboardingStatus`): How Eva works, Your role, Theme and Updates,
 * with Back / Continue and "Get started", which marks it done
 * (`auth.completeOnboarding`). It cannot be dismissed, as the web's. The web's
 * Typography step is left out: the phone has no font, spacing or radius
 * settings.
 */
export function WelcomeSetup() {
  const router = useRouter();
  const onboarding = useQuery(api.auth.getOnboardingStatus, {});
  const personalisation = useQuery(api.auth.getPersonalisation, {});
  const completeOnboarding = useMutation(api.auth.completeOnboarding).withOptimisticUpdate((store) => {
    store.setQuery(api.auth.getOnboardingStatus, {}, { show: false });
  });
  const [index, setIndex] = useState(0);
  if (onboarding?.show !== true || !personalisation) return null;
  const step = STEPS[index] ?? STEPS[0];
  const last = index === STEPS.length - 1;
  const finish = () => {
    completeOnboarding({}).catch(() => toast.error("Couldn't complete onboarding", { id: "onboarding-complete" }));
  };

  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent dismissible={false}>
        <DialogHeader>
          <View className="flex-row items-center gap-3">
            <IconEva title="Eva" size={28} />
            <View className="min-w-0 flex-1">
              <DialogTitle>Welcome to Eva!</DialogTitle>
              <DialogDescription>{step.description}</DialogDescription>
            </View>
          </View>
        </DialogHeader>
        <DialogBody>
          <View className="gap-5">
            <StepIndicator current={index} />
            {step.key === "intro" ? <IntroStep /> : null}
            {step.key === "role" ? (
              <SettingsSection title="Your role" description="Choose how Eva should explain work to you. This shapes communication style, not what code changes are made." bodyVariant="list">
                <RolePresetRows role={personalisation.role} />
              </SettingsSection>
            ) : null}
            {step.key === "theme" ? (
              <View className="gap-5">
                <AppearanceTiles />
                <AccentSwatches />
              </View>
            ) : null}
            {step.key === "updates" ? (
              <UpdatesStep
                onOpenSettings={() => {
                  finish();
                  router.push("/settings");
                }}
              />
            ) : null}
          </View>
        </DialogBody>
        <DialogFooter>
          {index === 0 ? (
            <Button variant="ghost" disabled>
              Skip for now
            </Button>
          ) : (
            <Button variant="ghost" onPress={() => setIndex(index - 1)}>
              Back
            </Button>
          )}
          <Button onPress={() => (last ? finish() : setIndex(index + 1))}>{last ? "Get started" : "Continue"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StepIndicator({ current }: { current: number }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="flex-row flex-wrap items-center justify-center gap-2" accessibilityLabel={`Step ${current + 1} of ${STEPS.length}`}>
      {STEPS.map((step, index) => {
        const active = index === current;
        const done = index < current;
        return (
          <View key={step.key} className="flex-row items-center gap-2">
            <View
              className="size-7 items-center justify-center rounded-full"
              style={{ backgroundColor: active ? theme.primary : done ? withAlpha(theme.primary, 0.15) : theme.secondary }}
            >
              <Text
                className="font-instrument-sans-medium text-xs"
                style={{ fontWeight: "500", fontVariant: ["tabular-nums"], color: active ? theme.primaryForeground : done ? theme.primary : theme.mutedForeground }}
              >
                {index + 1}
              </Text>
            </View>
            {active ? (
              <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground, fontWeight: "500" }}>
                {step.label}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function IntroStep() {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="gap-4">
      <Text className="font-instrument-sans text-sm leading-relaxed" style={{ color: theme.mutedForeground }}>
        {WELCOME_INTRO.lead}
      </Text>
      <View className="gap-2">
        {PLATFORM_SECTIONS.map((section) => {
          const Icon = SECTION_ICONS[section.key];
          return (
            <View key={section.key} className="gap-2 rounded-2xl p-3" style={{ backgroundColor: withAlpha(theme.secondary, 0.6) }}>
              <View className="flex-row items-center gap-2">
                <View className="size-7 items-center justify-center rounded-md" style={{ backgroundColor: withAlpha(theme.primary, 0.1) }}>
                  <Icon size={14} color={theme.primary} />
                </View>
                <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                  {section.label}
                </Text>
              </View>
              <Text className="font-instrument-sans text-xs leading-relaxed" style={{ color: theme.mutedForeground }}>
                {section.longDesc}
              </Text>
            </View>
          );
        })}
      </View>
      <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
        {WELCOME_INTRO.close}
      </Text>
    </View>
  );
}

function UpdatesStep({ onOpenSettings }: { onOpenSettings: () => void }) {
  const theme = EVA_THEME[useScheme()];
  const prefs = useQuery(api.auth.getNotificationPrefs, {});
  const setPrefs = useMutation(api.auth.setNotificationPrefs).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.auth.getNotificationPrefs, {});
    if (current) store.setQuery(api.auth.getNotificationPrefs, {}, { ...current, ...args });
  });
  const emailOn = prefs?.email ?? true;
  return (
    <View className="gap-5">
      <View className="min-h-14 flex-row items-center justify-between gap-3 rounded-2xl px-3" style={{ backgroundColor: withAlpha(theme.secondary, 0.6) }}>
        <View className="flex-row items-center gap-2">
          <IconMail size={14} color={theme.primary} />
          <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
            Email
          </Text>
        </View>
        <SettingsSwitch checked={emailOn} disabled={prefs === undefined} onCheckedChange={(email) => void setPrefs({ email })} />
      </View>
      <Pressable accessibilityRole="button" onPress={onOpenSettings} hitSlop={8} className="min-h-11 flex-row items-center gap-1.5 self-start active:opacity-70">
        <Text className="font-instrument-sans text-sm" style={{ color: theme.primary }}>
          Notification settings
        </Text>
        <IconArrowRight size={14} color={theme.primary} />
      </Pressable>
    </View>
  );
}
