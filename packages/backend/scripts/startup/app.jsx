import { hadSession } from "@/lib/appStartup";
import { createRoot } from "react-dom/client";
import { createRootRoute, createRouter } from "@tanstack/react-router";
import { Authenticated } from "convex/react";
import { InnerApp } from "@/InnerApp";
import { ShellTiming } from "@/lib/components/ShellTiming";
const root = document.getElementById("root");
const routeTree = createRootRoute({
  component: () => <Authenticated><ShellTiming />Signed in</Authenticated>,
});
createRoot(root).render(<InnerApp hadSession={hadSession} router={createRouter({ routeTree })} />);
