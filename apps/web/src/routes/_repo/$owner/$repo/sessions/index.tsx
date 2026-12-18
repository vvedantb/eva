import { createFileRoute } from "@tanstack/react-router";
import { SelectCodebase } from "@/lib/components/new-work/SelectCodebase";
import { EvaSetupCard } from "./_components/EvaSetupCard";
import { ComposerActionCards } from "./_components/ComposerActionCards";

export const Route = createFileRoute("/_repo/$owner/$repo/sessions/")({
  component: SessionsPage,
});

function SessionsPage() {
  return (
    <SelectCodebase>
      <div className="flex w-full flex-col gap-3">
        <EvaSetupCard />
        <ComposerActionCards />
      </div>
    </SelectCodebase>
  );
}
