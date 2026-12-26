import { api, type Id } from "@eva/backend";
import { useAction } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useState } from "react";

export type ConvexEnvironment = FunctionArgs<
  typeof api.convexDeployments.pick
>["environment"];

export const CONVEX_ENVIRONMENTS: ReadonlyArray<{
  id: ConvexEnvironment;
  label: string;
}> = [
  { id: "prod", label: "Production" },
  { id: "staging", label: "Development" },
];

type Options = FunctionReturnType<typeof api.convexDeployments.listOptions>;

type OptionsState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "ready"; options: Options };

/** Loads the deployment list when a picker first opens, and saves a pick. */
export function useConvexDeploymentPicker(
  repoId: Id<"githubRepos">,
  onError: (message: string) => void,
) {
  const listOptions = useAction(api.convexDeployments.listOptions);
  const pickDeployment = useAction(api.convexDeployments.pick);
  const [state, setState] = useState<OptionsState>({ kind: "idle" });
  const [saving, setSaving] = useState<ConvexEnvironment | null>(null);

  const load = () => {
    if (state.kind === "loading" || state.kind === "ready") return;
    setState({ kind: "loading" });
    listOptions({ repoId }).then(
      (options) => setState({ kind: "ready", options }),
      () => {
        setState({ kind: "failed" });
        onError("Couldn't load Convex deployments");
      },
    );
  };

  const pick = (environment: ConvexEnvironment, name: string | null) => {
    setSaving(environment);
    pickDeployment({ repoId, environment, name }).then(
      () => setSaving(null),
      () => {
        setSaving(null);
        onError("Couldn't save the Convex deployment");
      },
    );
  };

  return { state, saving, load, pick };
}
