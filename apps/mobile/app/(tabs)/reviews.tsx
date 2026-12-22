import { PageHeader } from "@vvedantb/native-ui/layout";
import { ReviewsSection } from "@/reviews/ReviewsSection";
import { SearchButton } from "@/ui/SearchButton";
import { TabScreen } from "@vvedantb/native-ui/expo-router";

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
