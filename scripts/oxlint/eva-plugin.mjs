const message =
  "Do not throw `redirect({ href })` from a route. A hover preload follows the redirect with `buildLocation`, which ignores `href`, so it loads the same route again and loops until the tab freezes. Pass `to` (and `search`) instead, for example with `hrefToNavigateOptions(href)`.";

function isHrefProperty(property) {
  return (
    property.type === "Property" &&
    !property.computed &&
    ((property.key.type === "Identifier" && property.key.name === "href") ||
      (property.key.type === "Literal" && property.key.value === "href"))
  );
}

/** Repo-local oxlint rules. `no-href-redirect` flags TanStack Router `redirect()` calls that pass `href`. */
export default {
  meta: { name: "eva" },
  rules: {
    "no-href-redirect": {
      meta: { type: "problem", docs: { description: message } },
      create(context) {
        const routerRedirects = new Set();
        return {
          ImportDeclaration(node) {
            if (node.source.value !== "@tanstack/react-router") return;
            for (const specifier of node.specifiers) {
              if (
                specifier.type === "ImportSpecifier" &&
                specifier.imported.name === "redirect"
              ) {
                routerRedirects.add(specifier.local.name);
              }
            }
          },
          CallExpression(node) {
            if (
              node.callee.type !== "Identifier" ||
              !routerRedirects.has(node.callee.name)
            ) {
              return;
            }
            const options = node.arguments[0];
            if (options?.type !== "ObjectExpression") return;
            const href = options.properties.find(isHrefProperty);
            if (href) context.report({ node: href, message });
          },
        };
      },
    },
  },
};
