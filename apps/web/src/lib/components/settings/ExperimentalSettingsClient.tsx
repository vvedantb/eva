import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@eva/backend";
import {
  EXPERIMENTAL_FLAG_GROUPS,
  EXPERIMENTAL_FLAGS_INTRO,
  searchExperimentalFlags,
  type ExperimentalFlagKey,
} from "@eva/shared/experimentalFlags";
import { patchLoadedQuery } from "@vvedantb/server";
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
  const flags = useQuery(api.auth.getExperimentalFlags);
  const setFlag = useMutation(
    api.auth.setExperimentalFlag,
  ).withOptimisticUpdate((localStore, args) => {
    patchLoadedQuery(localStore, api.auth.getExperimentalFlags, {}, (cur) => ({
      ...cur,
      [args.key]: args.enabled,
    }));
  });

  const toggle = (key: ExperimentalFlagKey, enabled: boolean) => {
    void catchMutationError(
      setFlag({ key, enabled }),
      "Couldn't update setting",
      `experimental-${key}`,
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
              key={flag.key}
              index={GROUP_START_INDEX[groupIndex] + flagIndex}
              fast
              staggerMax={8}
            >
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
            </ListEnter>
          ))}
        </SettingsSection>
      ))}
    </SettingsPage>
  );
}
