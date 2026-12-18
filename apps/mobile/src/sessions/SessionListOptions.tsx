import {
  APP_SORT_LABELS,
  APP_SORT_ORDERS,
  clampSessionPreviewCount,
  DEFAULT_SESSION_PREVIEW_COUNT,
  MAX_SESSION_PREVIEW_COUNT,
  MIN_SESSION_PREVIEW_COUNT,
  SESSION_LIST_GROUPING_LABELS,
  SESSION_LIST_GROUPINGS,
  SESSION_SORT_LABELS,
  SESSION_SORT_ORDERS,
  type AppSortOrder,
  type SessionListGrouping,
  type SessionSortOrder,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { RAIL_SECTION_VIEWS, RAIL_VIEW_LABELS, type RailView } from "@eva/shared/railView";
import { IconAdjustmentsHorizontal, IconCategory, IconLayoutList, IconList, IconMinus, IconPlus, IconSortDescending, IconUser } from "@tabler/icons-react-native";
import { HeaderIconButton, SheetRow, MenuDivider, MenuSheet, SubmenuRow } from "@vvedantb/native-ui/primitives";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { z } from "zod";
import { jsonParser, persistedStore } from "@/storage/persistedStore";
import { useScheme } from "@/ui/theme";

/** The web Sessions sidebar options the phone list keeps (not its List/Folder layout: the phone has one). */
export type SessionListSettings = {
  appSortOrder: AppSortOrder;
  sessionSortOrder: SessionSortOrder;
  showAll: boolean;
  sessionPreviewCount: number;
  groupBy: SessionListGrouping;
};

const DEFAULTS: SessionListSettings = {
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
  groupBy: z.enum(SESSION_LIST_GROUPINGS).catch(DEFAULTS.groupBy),
});

const settingsStore = persistedStore<SessionListSettings>("sessionListSettings", DEFAULTS, jsonParser(settingsSchema));

/** The list options and a setter that changes one or more of them. */
export function useSessionListSettings(): [SessionListSettings, (patch: Partial<SessionListSettings>) => void] {
  return [settingsStore.useValue("all"), (patch) => settingsStore.set("all", { ...settingsStore.get("all"), ...patch })];
}

type Page = "root" | "view" | "group" | "projects" | "threads";

/** The one options and filters header button of the Sessions and Projects tabs, as the web `SidebarOptionsTrigger`. */
export function SessionsOptionsTrigger({ onPress, label = "Sessions options" }: { onPress: () => void; label?: string }) {
  const foreground = EVA_THEME[useScheme()].foreground;
  return (
    <HeaderIconButton label={label} onPress={onPress}>
      <IconAdjustmentsHorizontal size={18} color={foreground} />
    </HeaderIconButton>
  );
}

/** The options sheet's "View" row, first in both views, as the web View submenu. */
export function SessionViewRow({ view, onPress }: { view: RailView; onPress: () => void }) {
  return <SubmenuRow icon={IconLayoutList} title="View" detail={RAIL_VIEW_LABELS[view]} onPress={onPress} />;
}

/** The "View" page: List or Board (`RAIL_SECTION_VIEWS.sessions`). */
export function SessionViewChoices({
  view,
  onPick,
  views = RAIL_SECTION_VIEWS.sessions,
}: {
  view: RailView;
  onPick: (view: RailView) => void;
  views?: readonly RailView[];
}) {
  return views.map((option) => (
    <SheetRow key={option} title={RAIL_VIEW_LABELS[option]} active={view === option} onPress={() => onPick(option)} />
  ));
}

/**
 * The web Sessions sidebar's options menu (`SessionsSidebarOptionsMenu`) for
 * the List view, as a header button and a sheet: View, Group by (Status or
 * App), Sort projects and Sort threads (each a page of choices), Only my
 * sessions, and Visible threads (2 to 10 rows per section before "Show
 * more"); Sort projects and Visible threads show only when grouped by App.
 * In the web's words. A choice applies at once.
 */
export function SessionListOptionsButton({ onViewChange }: { onViewChange: (view: RailView) => void }) {
  const theme = EVA_THEME[useScheme()];
  const [settings, update] = useSessionListSettings();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<Page>("root");
  const title =
    page === "view"
      ? "View"
      : page === "group"
        ? "Group by"
        : page === "projects"
          ? "Sort projects"
          : page === "threads"
            ? "Sort threads"
            : "Sessions options";

  return (
    <>
      <SessionsOptionsTrigger
        onPress={() => {
          setPage("root");
          setOpen(true);
        }}
      />
      <MenuSheet open={open} onOpenChange={setOpen} title={title} onBack={page === "root" ? undefined : () => setPage("root")}>
        {page === "view" ? (
          <SessionViewChoices
            view="list"
            onPick={(view) => {
              setOpen(false);
              onViewChange(view);
            }}
          />
        ) : page === "group" ? (
          SESSION_LIST_GROUPINGS.map((grouping) => (
            <SheetRow
              key={grouping}
              title={SESSION_LIST_GROUPING_LABELS[grouping]}
              active={settings.groupBy === grouping}
              onPress={() => update({ groupBy: grouping })}
            />
          ))
        ) : page === "projects" ? (
          APP_SORT_ORDERS.map((order) => (
            <SheetRow
              key={order}
              title={APP_SORT_LABELS[order]}
              active={settings.appSortOrder === order}
              onPress={() => update({ appSortOrder: order })}
            />
          ))
        ) : page === "threads" ? (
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
            <SessionViewRow view="list" onPress={() => setPage("view")} />
            <SubmenuRow
              icon={IconCategory}
              title="Group by"
              detail={SESSION_LIST_GROUPING_LABELS[settings.groupBy]}
              onPress={() => setPage("group")}
            />
            {settings.groupBy === "app" ? (
              <SubmenuRow
                icon={IconSortDescending}
                title="Sort projects"
                detail={APP_SORT_LABELS[settings.appSortOrder]}
                onPress={() => setPage("projects")}
              />
            ) : null}
            <SubmenuRow
              icon={IconList}
              title="Sort threads"
              detail={SESSION_SORT_LABELS[settings.sessionSortOrder]}
              onPress={() => setPage("threads")}
            />
            <SheetRow
              icon={IconUser}
              title="Show all sessions"
              multiple
              active={settings.showAll}
              onPress={() => update({ showAll: !settings.showAll })}
            />
            {settings.groupBy === "app" ? (
              <>
                <MenuDivider />
                <View className="min-h-14 flex-row items-center gap-3 px-4">
                  <Text className="font-instrument-sans min-w-0 flex-1 text-base" style={{ color: theme.foreground }}>
                    Visible threads
                  </Text>
                  <StepButton
                    label="Fewer visible threads"
                    icon={IconMinus}
                    disabled={settings.sessionPreviewCount <= MIN_SESSION_PREVIEW_COUNT}
                    onPress={() => update({ sessionPreviewCount: clampSessionPreviewCount(settings.sessionPreviewCount - 1) })}
                  />
                  <Text
                    accessibilityLabel={`${settings.sessionPreviewCount} visible threads`}
                    className="font-instrument-sans-medium w-6 text-center text-base"
                    style={{ color: theme.foreground, fontVariant: ["tabular-nums"] }}
                  >
                    {settings.sessionPreviewCount}
                  </Text>
                  <StepButton
                    label="More visible threads"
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
