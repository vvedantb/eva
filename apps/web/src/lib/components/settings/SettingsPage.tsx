import {
  SettingsPage as KitSettingsPage,
  type SettingsPageProps as KitSettingsPageProps,
} from "@vvedantb/ui";
import { PageWrapper } from "@/lib/components/PageWrapper";

type SettingsPageProps = Omit<KitSettingsPageProps, "layout">;

export function SettingsPage(props: SettingsPageProps) {
  return (
    <KitSettingsPage
      {...props}
      layout={({ title, headerRight, toolbar, tabs, fillHeight, children }) => (
        <PageWrapper
          title={title}
          headerRight={headerRight}
          toolbar={toolbar}
          tabs={tabs}
          fillHeight={fillHeight}
        >
          {children}
        </PageWrapper>
      )}
    />
  );
}
