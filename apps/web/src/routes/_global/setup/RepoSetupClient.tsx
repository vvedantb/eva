import { pendingRoots, repoAdditionKey, updateAddition } from "./repoAdditions";
import { useEffect, useReducer, useState, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAction, useMutation } from "convex/react";
import { api, GITHUB_AUTH_REQUIRED } from "@eva/backend";
import { Container } from "@/lib/components/ui/Container";
import { Button, Spinner, toast, userFacingErrorMessage } from "@vvedantb/ui";
import { RepoSetupList } from "./_components/RepoSetupList";
import {
  RepoSetupEmpty,
  RepoSetupError,
  RepoSetupLoading,
  RepoSetupNeedsAuth,
} from "./_components/RepoSetupStates";
import type { GitHubRepo } from "./_components/RepoSetupCard";
import type { MonorepoApp } from "./_components/MonorepoAppsPanel";

interface RepoSetupClientProps {
  installationId: string;
  autoSync: boolean;
}

export function RepoSetupClient({
  installationId,
  autoSync,
}: RepoSetupClientProps) {
  const navigate = useNavigate();

  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsGitHubAuth, setNeedsGitHubAuth] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);
  const [additions, dispatch] = useReducer(updateAddition, {});
  const pending = pendingRoots(repos, additions);
  const adding = Object.values(additions).some((entry) => entry?.phase === "adding");
  const [expandedRepo, setExpandedRepo] = useState<string | null>(null);
  const [monorepoApps, setMonorepoApps] = useState<
    Record<string, MonorepoApp[]>
  >({});
  const [detectingMonorepo, setDetectingMonorepo] = useState<string | null>(
    null,
  );
  const syncedRef = useRef(false);

  const connectRepo = useAction(api.github.connectRepo);
  const fetchRepos = useAction(api.github.listRepos);
  const detectMonorepo = useAction(api.github.detectMonorepoApps);
  const startGitHubAuthorization = useMutation(
    api.githubUserAuth.startUserAuthorization,
  );

  useEffect(() => {
    fetchRepos({ installationId: Number(installationId) })
      .then((data) => {
        setRepos(data);
        setLoading(false);
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : "";
        if (message.includes(GITHUB_AUTH_REQUIRED)) {
          setNeedsGitHubAuth(true);
        } else {
          setError(
            userFacingErrorMessage(
              err instanceof Error ? err : null,
              "Couldn't read this installation's repositories.",
            ),
          );
        }
        setLoading(false);
      });
  }, [installationId, fetchRepos]);

  const handleAuthorizeGitHub = async () => {
    if (authorizing) return;
    setAuthorizing(true);
    try {
      const url = await startGitHubAuthorization({
        installationId: Number(installationId),
      });
      window.location.href = url;
    } catch (err) {
      setError(
        userFacingErrorMessage(
          err instanceof Error ? err : null,
          "Couldn't start GitHub authorization.",
        ),
      );
      setAuthorizing(false);
    }
  };

  const addRepoEntry = async (repo: GitHubRepo, rootDirectory?: string) => {
    const key = repoAdditionKey(repo.fullName, rootDirectory);
    const previous = additions[key];
    if (previous?.phase === "added") return true;
    if (previous?.phase === "adding") return false;

    dispatch({ key, phase: "adding" });
    try {
      await connectRepo({
        owner: repo.owner,
        name: repo.name,
        installationId: Number(installationId),
        rootDirectory,
      });
      dispatch({ key, phase: "added" });
      return true;
    } catch (err) {
      const reason = userFacingErrorMessage(
        err instanceof Error ? err : null,
        "Something went wrong.",
      );
      dispatch({ key, phase: "failed", reason });
      if (rootDirectory) toast.error(`Couldn't add ${key}. ${reason}`);
      return false;
    }
  };

  const handleAddAll = async () => {
    if (syncing || adding || pending.length === 0) return;
    setSyncing(true);

    const results = await Promise.all(
      pending.map((repo) => addRepoEntry(repo)),
    );
    setSyncing(false);

    const failed = results.filter((added) => !added);
    if (failed.length > 0) {
      toast.error(
        `Could not add ${failed.length} of ${pending.length} repositories. Retry them below.`,
      );
      return;
    }
    navigate({ to: "/home" });
  };

  /* eslint-disable no-effect/no-event-handler, no-effect/no-adjust-state-on-prop-change, no-effect/no-derived-state --
     `?autoSync` returning from the GitHub App install means "add everything as
     soon as the repo list loads"; the trigger is the redirect back, not a
     click, and the ref keeps it to once. */
  useEffect(() => {
    if (!loading && repos.length > 0 && autoSync && !syncedRef.current) {
      syncedRef.current = true;
      handleAddAll();
    }
  }, [loading, repos, autoSync]);
  /* eslint-enable no-effect/no-event-handler, no-effect/no-adjust-state-on-prop-change, no-effect/no-derived-state */

  const handleDetectMonorepo = async (repo: GitHubRepo) => {
    if (expandedRepo === repo.fullName) {
      setExpandedRepo(null);
      return;
    }

    setExpandedRepo(repo.fullName);

    if (monorepoApps[repo.fullName]) return;

    setDetectingMonorepo(repo.fullName);
    try {
      const apps = await detectMonorepo({
        installationId: Number(installationId),
        owner: repo.owner,
        name: repo.name,
      });
      setMonorepoApps((prev) => ({ ...prev, [repo.fullName]: apps }));
    } catch {
      setMonorepoApps((prev) => ({ ...prev, [repo.fullName]: [] }));
    }
    setDetectingMonorepo(null);
  };

  if (loading) return <RepoSetupLoading />;

  if (needsGitHubAuth) {
    return (
      <RepoSetupNeedsAuth
        authorizing={authorizing}
        error={error}
        onAuthorize={handleAuthorizeGitHub}
        onCancel={() => navigate({ to: "/home" })}
      />
    );
  }

  if (error) {
    return (
      <RepoSetupError error={error} onBack={() => navigate({ to: "/home" })} />
    );
  }

  if (repos.length === 0) return <RepoSetupEmpty />;

  return (
    <Container>
      <div className="max-w-2xl mx-auto py-4 sm:py-8">
        <h1 className="text-xl sm:text-2xl font-medium text-foreground mb-2 text-balance">
          GitHub App Installed
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground mb-4 sm:mb-6">
          Select which codebases you want to add to Eva.
        </p>

        <RepoSetupList
          repos={repos}
          additions={additions}
          expandedRepo={expandedRepo}
          monorepoApps={monorepoApps}
          detectingMonorepo={detectingMonorepo}
          onToggleExpand={(repo) => void handleDetectMonorepo(repo)}
          onAdd={(repo) => void addRepoEntry(repo)}
          onAddApp={(repo, path) => void addRepoEntry(repo, path)}
        />

        <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
          <Button
            className="flex-1"
            onClick={handleAddAll}
            disabled={syncing || adding || pending.length === 0}
          >
            {syncing ? <Spinner size="sm" /> : null}
            {syncing ? "Adding codebases" : "Add All & Continue"}
          </Button>
          <Button variant="secondary" onClick={() => navigate({ to: "/home" })}>
            Done
          </Button>
        </div>
      </div>
    </Container>
  );
}
