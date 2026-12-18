import { createFileRoute } from "@tanstack/react-router";
import { NewWorkEmptyState } from "@/lib/components/new-work/NewWorkEmptyState";
import { useRepo } from "@/lib/contexts/RepoContext";
import { EvaSetupCard } from "./_components/EvaSetupCard";
import { ComposerActionCards } from "./_components/ComposerActionCards";

export const Route = createFileRoute("/_repo/$owner/$repo/sessions/")({
  component: SessionsPage,
});

function SessionsPage() {
  const { repo } = useRepo();
  return (
    <NewWorkEmptyState repoId={repo._id}>
      <div className="flex w-full flex-col gap-3">
        <EvaSetupCard />
        <ComposerActionCards />
      </div>
    </NewWorkEmptyState>
  );
}
