import { PageHeader } from "@vvedantb/native-ui/layout";
import { ReviewsSection } from "@/reviews/ReviewsSection";
import { SearchButton } from "@/ui/SearchButton";
import { TabScreen } from "@vvedantb/native-ui/expo-router";

/**
 * The Reviews tab: the web Reviews pages (pull requests to review), once a
 * section of Sessions. Search, as on Inbox; no "+", as the web. Simple
 * view hides the tab, as the web Reviews route redirects away there.
 */
export default function ReviewsScreen() {
  return (
    <TabScreen>
      <PageHeader
        title="Reviews"
        action={<SearchButton />}
      />
      <ReviewsSection />
    </TabScreen>
  );
}
