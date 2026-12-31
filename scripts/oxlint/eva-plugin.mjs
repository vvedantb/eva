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

const viewInTextMessage =
  "Do not put a native view (View, Pressable, Image, Svg, an icon) inside <Text>. When that <Text> is nested in another <Text> (a markdown paragraph), Android Fabric has no native parent for the view and crashes with `Unable to find parentView for tag` when it unmounts. Render the view beside the <Text>, or use text only.";

const TEXT_SOURCES = new Set(["react-native", "@vvedantb/native-ui/primitives"]);
const VIEW_SOURCES = new Set(["react-native-svg", "@vvedantb/native-ui/icons", "lucide-react-native", "expo-image"]);
const ANIMATED_SOURCES = new Set(["react-native", "react-native-reanimated"]);

function jsxName(name) {
  if (name.type === "JSXIdentifier") return { object: null, property: name.name };
  if (name.type === "JSXMemberExpression" && name.object.type === "JSXIdentifier") {
    return { object: name.object.name, property: name.property.name };
  }
  return null;
}

function isChildBoundary(node) {
  return node.type === "JSXAttribute" || node.type === "FunctionDeclaration";
}

const livePickerMessage =
  "Do not subscribe to this picker list with `useQuery`. It re-runs on every session or skill change while a page is open. Use `useRepoTags` or `useMentionData` (@eva/shared/pointInTimeQuery), or `useRepoSkillPicker` (@eva/shared/repoSkillPicker).";

const PICKER_QUERIES = new Set(["sessions.listTags", "mentions.listData", "repoSkills.listForPicker"]);

function apiPath(node) {
  if (node?.type !== "MemberExpression" || node.object.type !== "MemberExpression") return null;
  const { object, property } = node.object;
  return object.type === "Identifier" && object.name === "api" ? `${property.name}.${node.property.name}` : null;
}

const sessionAccessMessage =
  "Repo access does not open a session: one on a person's own computer is theirs alone. Use `hasSessionAccess`, `hasSessionChatAccess` or `hasTaskAccess` (convex/functions.ts).";

const SESSION_NAME = /(session|chat|parent|resolved)$/i;

function namesSession(node) {
  if (node?.type === "Identifier") return SESSION_NAME.test(node.name);
  return node?.type === "MemberExpression" && !node.computed && SESSION_NAME.test(node.property.name);
}

const ownIconsMessage =
  "Do not import icons from Tabler. Use `@vvedantb/ui/icons` on web and `@vvedantb/native-ui/icons` on mobile: the names and props match.";

export default {
  meta: { name: "eva" },
  rules: {
    "no-repo-access-for-session": {
      meta: { type: "problem", docs: { description: sessionAccessMessage } },
      create(context) {
        return {
          CallExpression(node) {
            if (node.callee.type !== "Identifier" || node.callee.name !== "hasRepoAccess") return;
            const repoId = node.arguments[1];
            if (repoId?.type !== "MemberExpression" || repoId.property.name !== "repoId") return;
            if (namesSession(repoId.object)) context.report({ node, message: sessionAccessMessage });
          },
        };
      },
    },
    "no-live-picker-query": {
      meta: { type: "problem", docs: { description: livePickerMessage } },
      create(context) {
        return {
          CallExpression(node) {
            if (node.callee.type !== "Identifier" || node.callee.name !== "useQuery") return;
            if (PICKER_QUERIES.has(apiPath(node.arguments[0]))) {
              context.report({ node, message: livePickerMessage });
            }
          },
        };
      },
    },
    "no-view-in-text": {
      meta: { type: "problem", docs: { description: viewInTextMessage } },
      create(context) {
        const textNames = new Set();
        const viewNames = new Set();
        const animatedNames = new Set();
        const kindOf = (name) => {
          const parts = jsxName(name);
          if (parts === null) return null;
          if (parts.object === null) {
            if (textNames.has(parts.property)) return "text";
            return viewNames.has(parts.property) ? "view" : null;
          }
          if (!animatedNames.has(parts.object)) return null;
          return parts.property === "Text" ? "text" : "view";
        };
        return {
          ImportDeclaration(node) {
            const source = node.source.value;
            for (const specifier of node.specifiers) {
              const local = specifier.local.name;
              if (specifier.type === "ImportDefaultSpecifier" || specifier.type === "ImportNamespaceSpecifier") {
                if (ANIMATED_SOURCES.has(source) && local === "Animated") animatedNames.add(local);
                if (VIEW_SOURCES.has(source) && specifier.type === "ImportDefaultSpecifier") viewNames.add(local);
                continue;
              }
              const imported = specifier.imported.type === "Identifier" ? specifier.imported.name : specifier.imported.value;
              if (imported === "Text" && TEXT_SOURCES.has(source)) textNames.add(local);
              else if (imported === "Animated" && ANIMATED_SOURCES.has(source)) animatedNames.add(local);
              else if (VIEW_SOURCES.has(source)) viewNames.add(local);
              else if (source === "react-native" && /^[A-Z]/.test(imported)) viewNames.add(local);
            }
          },
          JSXElement(node) {
            if (kindOf(node.openingElement.name) !== "view") return;
            for (let current = node.parent; current && !isChildBoundary(current); current = current.parent) {
              if (current.type === "JSXElement" && kindOf(current.openingElement.name) === "text") {
                context.report({ node: node.openingElement, message: viewInTextMessage });
                return;
              }
            }
          },
        };
      },
    },
    "own-icons": {
      meta: { type: "problem", docs: { description: ownIconsMessage } },
      create(context) {
        return {
          ImportDeclaration(node) {
            if (node.source.value.startsWith("@tabler/")) {
              context.report({ node, message: ownIconsMessage });
            }
          },
        };
      },
    },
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
