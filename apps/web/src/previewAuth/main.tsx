import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { lazyClerkUI } from "@vvedantb/ui";
import { ClerkProvider } from "@clerk/react";
import { clientEnv } from "@/env/client";
import { PreviewHandoff } from "./PreviewHandoff";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ClerkProvider
        ui={{ ClerkUI: lazyClerkUI(clientEnv.VITE_CLERK_PUBLISHABLE_KEY) }}
        publishableKey={clientEnv.VITE_CLERK_PUBLISHABLE_KEY}
      >
        <PreviewHandoff />
      </ClerkProvider>
    </StrictMode>,
  );
}
