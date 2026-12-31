import { PageHeaderBar, type PageLayout } from "@vvedantb/ui";
import { usePageEntrance } from "@/lib/firstLoad";

export interface PageHeaderProps {
  title?: React.ReactNode;
  titleAfter?: React.ReactNode;
  headerCenter?: React.ReactNode;
  headerRight?: React.ReactNode;
  toolbar?: React.ReactNode;
  tabs?: React.ReactNode;
  showBack?: boolean;
  onBack?: () => void;
  layout?: PageLayout;
}

export function PageHeader(props: PageHeaderProps) {
  const animated = usePageEntrance();
  return (
    <PageHeaderBar
      {...props}
      animated={animated}
      titleLayout="inline"
      headerColumns="three-at-md"
    />
  );
}
