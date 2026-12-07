import { useState } from "react";
import {
  EXPERIMENTAL_FLAG_GROUPS,
  EXPERIMENTAL_FLAGS_INTRO,
  searchExperimentalFlags,
  useExperimentalFlagSettings,
  type ExperimentalFlagKey,
} from "@eva/shared/experimentalFlags";
import { simpleViewState } from "@eva/shared/simpleView";
import {
  SearchInput,
  Spinner,
  Switch,
  SettingsToggleRow,
  SettingsSection,
  ListEnter,
} from "@vvedantb/ui";
import { SettingsPage } from "@/lib/components/settings/SettingsPage";
import { catchMutationError } from "@/lib/utils/mutationToast";

const GROUP_START_INDEX = EXPERIMENTAL_FLAG_GROUPS.map((_, groupIndex) =>
  EXPERIMENTAL_FLAG_GROUPS.slice(0, groupIndex).reduce(
    (count, group) => count + group.flags.length,
    0,
  ),
);

const pageDescription = (
  <p className="px-4 text-pretty text-sm text-muted-foreground">
    {EXPERIMENTAL_FLAGS_INTRO}
  </p>
);

export function ExperimentalSettingsClient() {
  const [search, setSearch] = useState("");
  const { flags, setFlag, setSimpleView } = useExperimentalFlagSettings();

  const toggle = (key: ExperimentalFlagKey, enabled: boolean) => {
    void catchMutationError(
      setFlag({ key, enabled }),
      "Couldn't update setting",
      `experimental-${key}`,
    );
  };

  const toggleSimpleView = (enabled: boolean) => {
    void catchMutationError(
      setSimpleView({ enabled }),
      "Couldn't update setting",
      "experimental-simpleView",
    );
  };

  if (flags === undefined) {
    return (
      <SettingsPage title="Experimental">
        {pageDescription}
        <div className="flex items-center justify-center py-12">
          <Spinner />
        </div>
      </SettingsPage>
    );
  }

  const visibleGroups = searchExperimentalFlags(search).map((group) => ({
    group,
    groupIndex: EXPERIMENTAL_FLAG_GROUPS.findIndex(
      (candidate) => candidate.title === group.title,
    ),
    flags: group.flags,
  }));

  return (
    <SettingsPage title="Experimental">
      {pageDescription}
      <div className="px-4">
        <SearchInput
          value={search}
          onChange={setSearch}
          onClear={() => setSearch("")}
          placeholder="Search experimental features"
          className="w-full max-w-none"
          inputClassName="h-9 rounded-lg text-sm"
        />
      </div>
      {visibleGroups.length === 0 && (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          No features match "{search.trim()}".
        </p>
      )}
      {visibleGroups.map(({ group, groupIndex, flags: groupFlags }) => (
        <SettingsSection
          key={group.title}
          title={group.title}
          bodyVariant="list"
        >
          {groupFlags.map((flag, flagIndex) => (
            <ListEnter
              key={"key" in flag ? flag.key : flag.master}
              index={GROUP_START_INDEX[groupIndex] + flagIndex}
              fast
              staggerMax={8}
            >
              {"key" in flag ? (
                <SettingsToggleRow
                  title={flag.title}
                  description={flag.description}
                  action={
                    <Switch
                      checked={flags[flag.key]}
                      onCheckedChange={(checked) => toggle(flag.key, checked)}
                      aria-label={flag.title}
                    />
                  }
                />
              ) : (
                <>
                  <SettingsToggleRow
                    title={flag.title}
                    description={flag.description}
                    action={
                      <div className="flex items-center gap-2">
                        {simpleViewState(flags) === "mixed" ? (
                          <span className="text-xs text-muted-foreground">
                            Mixed
                          </span>
                        ) : null}
                        <Switch
                          checked={simpleViewState(flags) === "on"}
                          onCheckedChange={toggleSimpleView}
                          aria-label={flag.title}
                        />
                      </div>
                    }
                  />
                  {flag.parts.map((part) => (
                    <div key={part.key} className="pl-6">
                      <SettingsToggleRow
                        title={part.title}
                        action={
                          <Switch
                            checked={flags[part.key]}
                            onCheckedChange={(checked) =>
                              toggle(part.key, checked)
                            }
                            aria-label={part.title}
                          />
                        }
                      />
                    </div>
                  ))}
                </>
              )}
            </ListEnter>
          ))}
        </SettingsSection>
      ))}
    </SettingsPage>
  );
}
