import { PageHeaderBar, type PageLayout } from "@vvedantb/ui";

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
  return (
    <PageHeaderBar
      {...props}
      animated
      titleLayout="inline"
      headerColumns="three-at-md"
    />
  );
}
