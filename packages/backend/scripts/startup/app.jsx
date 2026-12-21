import { hadSession } from "@/lib/appStartup";
import { createRoot } from "react-dom/client";
import { createRootRoute, createRoute, createRouter, Outlet } from "@tanstack/react-router";
import { Authenticated } from "convex/react";
import { InnerApp } from "@/InnerApp";
import { ShellTiming } from "@/lib/components/ShellTiming";
const root = document.getElementById("root");
const routeTree = createRootRoute({
  component: () => <Authenticated><ShellTiming /><Outlet />Signed in</Authenticated>,
});
const next = createRoute({ getParentRoute: () => routeTree, path: "/next", component: () => <div id="next">Next</div> });
const pages = ["repository", "project", "session", "inbox", "pull"].map(name => createRoute({
  getParentRoute: () => routeTree, path: "/" + name, component: () => <div id={name}>{name}</div>,
}));
const router = createRouter({ routeTree: routeTree.addChildren([next, ...pages]) });
window.navigateNext = async (name = "next") => {
  const start = performance.now();
  await router.navigate({ to: "/" + name });
  for (let i = 0; i < 20; i++) {
    await new Promise(requestAnimationFrame);
    if (document.getElementById(name)) return performance.now() - start;
  }
  throw new Error("Navigation did not commit");
};
createRoot(root).render(<InnerApp hadSession={hadSession} router={router} />);
