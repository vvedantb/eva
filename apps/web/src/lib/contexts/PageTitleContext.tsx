import { createPageTitleContext } from "@vvedantb/ui";

export const { PageTitleProvider, usePageTitle, usePageTitleSync } =
  createPageTitleContext({
    missingProviderMessage:
      "usePageTitle must be used within a PageTitleProvider",
  });
