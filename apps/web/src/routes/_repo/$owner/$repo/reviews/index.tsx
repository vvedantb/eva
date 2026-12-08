import { createFileRoute } from "@tanstack/react-router";
import { RailSectionEmptyState } from "@/lib/components/sidebar/RailSectionEmptyState";

export const Route = createFileRoute("/_repo/$owner/$repo/reviews/")({
  staticData: { title: "Reviews" },
  component: ReviewsIndexPage,
});

function ReviewsIndexPage() {
  return <RailSectionEmptyState section="reviews" />;
}
