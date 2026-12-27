import { readFileSync } from "node:fs";
import { SYSTEM_SKILLS } from "../packages/backend/convex/_systemSkills/registry";

const REPO_ROUTE = "/$owner/$repo";
const REPO_LINK = "/acme/web";

function webRoutes(): string[] {
  const tree = readFileSync(
    new URL("../apps/web/src/routeTree.gen.ts", import.meta.url),
    "utf8",
  );
  const block = tree.match(/interface FileRoutesByTo \{\n([\s\S]*?)\n\}/)?.[1] ?? "";
  return [...block.matchAll(/^ {2}'([^']+)'/gm)].flatMap(([, route]) => {
    const optional = /\/\{-(\$[^}]+)\}/;
    return optional.test(route)
      ? [route.replace(optional, ""), route.replace(optional, "/$1")]
      : [route];
  });
}

function matchesRoute(link: string, route: string): boolean {
  const linkParts = link.split("/");
  const routeParts = route.split("/");
  return (
    linkParts.length === routeParts.length &&
    routeParts.every((part, i) => part.startsWith("$") || part === linkParts[i])
  );
}

const routes = webRoutes();
const appRoutes = routes
  .filter((route) => route.startsWith(`${REPO_ROUTE}/`))
  .map((route) => route.slice(REPO_ROUTE.length));
const globalRoutes = routes.filter((route) => !route.startsWith(REPO_ROUTE));

const guide = SYSTEM_SKILLS["eva-info"].buildContent({
  owner: "acme",
  name: "web",
  baseBranch: "main",
});
const links = new Set(
  [...guide.matchAll(/\]\((\/[^)]*)\)/g)].map((match) => match[1]),
);
const broken = [...links].filter((link) =>
  link.startsWith(`${REPO_LINK}/`)
    ? !appRoutes.some((route) => matchesRoute(link.slice(REPO_LINK.length), route))
    : !globalRoutes.some((route) => matchesRoute(link, route)),
);

if (links.size === 0) {
  console.error("eva-info guide: found no links to check.");
  process.exitCode = 1;
}
if (broken.length > 0) {
  console.error(
    `eva-info guide links to pages the web app does not have: ${broken.join(", ")}. Fix them in packages/backend/convex/_systemSkills/evaInfo.ts.`,
  );
  process.exitCode = 1;
}
