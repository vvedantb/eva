import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ClerkProvider } from "@clerk/react";
import { clientEnv } from "@/env/client";
import { PreviewHandoff } from "./PreviewHandoff";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ClerkProvider prefetchUI={false} publishableKey={clientEnv.VITE_CLERK_PUBLISHABLE_KEY}>
        <PreviewHandoff />
      </ClerkProvider>
    </StrictMode>,
  );
}
