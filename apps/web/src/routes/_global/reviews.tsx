import { createFileRoute, Navigate } from "@tanstack/react-router";
import { RailSectionEmptyState } from "@/lib/components/sidebar/RailSectionEmptyState";
import { useSimpleView } from "@/lib/hooks/useSimpleView";

export const Route = createFileRoute("/_global/reviews")({
  staticData: { title: "Reviews" },
  component: ReviewsGlobalPage,
});

function ReviewsGlobalPage() {
  const simpleView = useSimpleView();
  if (simpleView) return <Navigate to="/home" replace />;
  return <RailSectionEmptyState section="reviews" />;
}
