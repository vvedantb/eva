const loaderMessage =
  "Do not use `async` or `await` in a route `loader` or `beforeLoad`. A hover preload runs every loader and waits for it, so an awaited read freezes the page. Keep the function synchronous: throw `redirect({ to })` or return plain values, and read data in components with Convex hooks.";

const LOADER_KEYS = new Set(["loader", "beforeLoad"]);

function isFunction(node) {
  return (
    node.type === "ArrowFunctionExpression" ||
    node.type === "FunctionExpression" ||
    node.type === "FunctionDeclaration"
  );
}

function isRouteLoaderFunction(node) {
  const property = node.parent;
  if (property?.type !== "Property" || property.value !== node) return false;
  if (property.computed) return false;
  const key = property.key;
  const name = key.type === "Identifier" ? key.name : String(key.value);
  return LOADER_KEYS.has(name);
}

function enclosingFunction(node) {
  let current = node.parent;
  while (current && !isFunction(current)) current = current.parent;
  return current;
}

/** Repo-local oxlint rules. `no-async-route-loader` flags `async` and `await` directly inside a route `loader` or `beforeLoad` function. */
export default {
  meta: { name: "eva" },
  rules: {
    "no-async-route-loader": {
      meta: { type: "problem", docs: { description: loaderMessage } },
      create(context) {
        const check = (node) => {
          if (node.async && isRouteLoaderFunction(node)) {
            context.report({ node, message: loaderMessage });
          }
        };
        return {
          ArrowFunctionExpression: check,
          FunctionExpression: check,
          AwaitExpression(node) {
            const fn = enclosingFunction(node);
            if (fn && isRouteLoaderFunction(fn)) {
              context.report({ node, message: loaderMessage });
            }
          },
        };
      },
    },
  },
};
