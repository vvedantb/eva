import {
  APP_SORT_LABELS,
  APP_SORT_ORDERS,
  clampSessionPreviewCount,
  DEFAULT_SESSION_PREVIEW_COUNT,
  MAX_SESSION_PREVIEW_COUNT,
  MIN_SESSION_PREVIEW_COUNT,
  WORK_LIST_GROUPING_LABELS,
  WORK_LIST_GROUPINGS,
  SESSION_SORT_LABELS,
  SESSION_SORT_ORDERS,
  type AppSortOrder,
  type WorkListGrouping,
  type SessionSortOrder,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconAdjustmentsHorizontal,
  IconCategory,
  IconLayoutList,
  IconList,
  IconMinus,
  IconPlus,
  IconSortDescending,
  IconUser,
} from "@vvedantb/native-ui/icons";
import { HeaderIconButton, SheetRow, MenuDivider, MenuSheet, SubmenuRow } from "@vvedantb/native-ui/primitives";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { z } from "zod";
import { jsonParser, persistedStore } from "@/storage/persistedStore";
import { useScheme } from "@/ui/theme";
import { WORK_VIEWS, type WorkView } from "@/work/workViews";

export type WorkListSettings = {
  appSortOrder: AppSortOrder;
  sessionSortOrder: SessionSortOrder;
  showAll: boolean;
  sessionPreviewCount: number;
  groupBy: WorkListGrouping;
};

const DEFAULTS: WorkListSettings = {
  appSortOrder: "updated_at",
  sessionSortOrder: "updated_at",
  showAll: false,
  sessionPreviewCount: DEFAULT_SESSION_PREVIEW_COUNT,
  groupBy: "status",
};

const settingsSchema = z.object({
  appSortOrder: z.enum(APP_SORT_ORDERS).catch(DEFAULTS.appSortOrder),
  sessionSortOrder: z.enum(SESSION_SORT_ORDERS).catch(DEFAULTS.sessionSortOrder),
  showAll: z.boolean().catch(DEFAULTS.showAll),
  sessionPreviewCount: z.number().transform(clampSessionPreviewCount).catch(DEFAULTS.sessionPreviewCount),
  groupBy: z.enum(WORK_LIST_GROUPINGS).catch(DEFAULTS.groupBy),
});

const settingsStore = persistedStore<WorkListSettings>("sessionListSettings", DEFAULTS, jsonParser(settingsSchema));

export function useWorkListSettings(): [WorkListSettings, (patch: Partial<WorkListSettings>) => void] {
  return [settingsStore.useValue("all"), (patch) => settingsStore.set("all", { ...settingsStore.get("all"), ...patch })];
}

type Page = "root" | "view" | "group" | "apps" | "sort";

export function OptionsTrigger({ onPress, label }: { onPress: () => void; label: string }) {
  const foreground = EVA_THEME[useScheme()].foreground;
  return (
    <HeaderIconButton label={label} onPress={onPress}>
      <IconAdjustmentsHorizontal size={18} color={foreground} />
    </HeaderIconButton>
  );
}

export function WorkViewRow({ view, onPress }: { view: WorkView; onPress: () => void }) {
  return <SubmenuRow icon={IconLayoutList} title="View" detail={WORK_VIEWS.find((option) => option.id === view)?.label} onPress={onPress} />;
}

export function WorkViewChoices({ view, onPick }: { view: WorkView; onPick: (view: WorkView) => void }) {
  return WORK_VIEWS.map((option) => (
    <SheetRow key={option.id} title={option.label} active={view === option.id} onPress={() => onPick(option.id)} />
  ));
}

/**
 * The web `WorkSidebarOptionsMenu` as a header button and a sheet, plus the
 * view picker. Sort apps and Visible rows show only when grouped by app. A
 * choice applies at once.
 */
export function WorkListOptionsButton({ onViewChange }: { onViewChange: (view: WorkView) => void }) {
  const theme = EVA_THEME[useScheme()];
  const [settings, update] = useWorkListSettings();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<Page>("root");
  const title =
    page === "view"
      ? "View"
      : page === "group"
        ? "Group by"
        : page === "apps"
          ? "Sort apps"
          : page === "sort"
            ? "Sort"
            : "Work options";

  return (
    <>
      <OptionsTrigger
        label="Work options"
        onPress={() => {
          setPage("root");
          setOpen(true);
        }}
      />
      <MenuSheet open={open} onOpenChange={setOpen} title={title} onBack={page === "root" ? undefined : () => setPage("root")}>
        {page === "view" ? (
          <WorkViewChoices
            view="list"
            onPick={(view) => {
              setOpen(false);
              onViewChange(view);
            }}
          />
        ) : page === "group" ? (
          WORK_LIST_GROUPINGS.map((grouping) => (
            <SheetRow
              key={grouping}
              title={WORK_LIST_GROUPING_LABELS[grouping]}
              active={settings.groupBy === grouping}
              onPress={() => update({ groupBy: grouping })}
            />
          ))
        ) : page === "apps" ? (
          APP_SORT_ORDERS.map((order) => (
            <SheetRow
              key={order}
              title={APP_SORT_LABELS[order]}
              active={settings.appSortOrder === order}
              onPress={() => update({ appSortOrder: order })}
            />
          ))
        ) : page === "sort" ? (
          SESSION_SORT_ORDERS.map((order) => (
            <SheetRow
              key={order}
              title={SESSION_SORT_LABELS[order]}
              active={settings.sessionSortOrder === order}
              onPress={() => update({ sessionSortOrder: order })}
            />
          ))
        ) : (
          <>
            <WorkViewRow view="list" onPress={() => setPage("view")} />
            <SubmenuRow
              icon={IconCategory}
              title="Group by"
              detail={WORK_LIST_GROUPING_LABELS[settings.groupBy]}
              onPress={() => setPage("group")}
            />
            {settings.groupBy === "app" ? (
              <SubmenuRow
                icon={IconSortDescending}
                title="Sort apps"
                detail={APP_SORT_LABELS[settings.appSortOrder]}
                onPress={() => setPage("apps")}
              />
            ) : null}
            <SubmenuRow
              icon={IconList}
              title="Sort"
              detail={SESSION_SORT_LABELS[settings.sessionSortOrder]}
              onPress={() => setPage("sort")}
            />
            <SheetRow
              icon={IconUser}
              title="Show everyone's work"
              multiple
              active={settings.showAll}
              onPress={() => update({ showAll: !settings.showAll })}
            />
            {settings.groupBy === "app" ? (
              <>
                <MenuDivider />
                <View className="min-h-14 flex-row items-center gap-3 px-4">
                  <Text className="font-instrument-sans min-w-0 flex-1 text-base" style={{ color: theme.foreground }}>
                    Visible rows
                  </Text>
                  <StepButton
                    label="Fewer visible rows"
                    icon={IconMinus}
                    disabled={settings.sessionPreviewCount <= MIN_SESSION_PREVIEW_COUNT}
                    onPress={() => update({ sessionPreviewCount: clampSessionPreviewCount(settings.sessionPreviewCount - 1) })}
                  />
                  <Text
                    accessibilityLabel={`${settings.sessionPreviewCount} visible rows`}
                    className="font-instrument-sans-medium w-6 text-center text-base"
                    style={{ color: theme.foreground, fontVariant: ["tabular-nums"] }}
                  >
                    {settings.sessionPreviewCount}
                  </Text>
                  <StepButton
                    label="More visible rows"
                    icon={IconPlus}
                    disabled={settings.sessionPreviewCount >= MAX_SESSION_PREVIEW_COUNT}
                    onPress={() => update({ sessionPreviewCount: clampSessionPreviewCount(settings.sessionPreviewCount + 1) })}
                  />
                </View>
              </>
            ) : null}
          </>
        )}
      </MenuSheet>
    </>
  );
}

function StepButton({ label, icon: Icon, disabled, onPress }: { label: string; icon: typeof IconPlus; disabled: boolean; onPress: () => void }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="h-11 w-11 items-center justify-center rounded-full active:opacity-70"
      style={{ backgroundColor: theme.muted, opacity: disabled ? 0.5 : 1 }}
    >
      <Icon size={16} color={theme.foreground} />
    </Pressable>
  );
}
