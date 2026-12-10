import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { RailSectionEmptyState } from "@/lib/components/sidebar/RailSectionEmptyState";

export const Route = createFileRoute("/_global/reviews")({
  staticData: { title: "Reviews" },
  component: ReviewsGlobalPage,
});

function ReviewsGlobalPage() {
  const simpleNavigation = useSimpleViewPart("navigation");
  if (simpleNavigation) return <Navigate to="/home" replace />;
  return <RailSectionEmptyState section="reviews" />;
}
