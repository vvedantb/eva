const fs = require("node:fs");
const path = require("node:path");
const { expoBabelConfig } = require("@vvedantb/config");

const TABLER = "@tabler/icons-react-native";
const VECTOR_ICONS = "@expo/vector-icons";

function tablerIconFiles() {
  const barrel = path.join(path.dirname(require.resolve(TABLER)), "..", "esm", "tabler-icons-react-native.mjs");
  const files = new Map();
  for (const [, names, file] of fs.readFileSync(barrel, "utf8").matchAll(/export \{ ([^}]+) \} from '\.\/icons\/(\w+)\.mjs'/g)) {
    for (const name of names.split(",")) files.set(name.trim().replace(/^default as /, ""), file);
  }
  return files;
}

function vectorIconSets() {
  const root = path.dirname(require.resolve(`${VECTOR_ICONS}/MaterialIcons`));
  return new Set(fs.readdirSync(root).filter((file) => /^[A-Z]\w+\.js$/.test(file)).map((file) => file.slice(0, -3)));
}

function deepIconImports({ types: t }) {
  const tabler = tablerIconFiles();
  const vector = vectorIconSets();
  const targets = {
    [TABLER]: (name) => (tabler.has(name) ? `${TABLER}/${tabler.get(name)}` : undefined),
    [VECTOR_ICONS]: (name) => (vector.has(name) ? `${VECTOR_ICONS}/${name}` : undefined),
  };
  return {
    name: "deep-icon-imports",
    visitor: {
      ImportDeclaration(importPath) {
        const target = targets[importPath.node.source.value];
        if (target === undefined || importPath.node.importKind === "type") return;
        const kept = [];
        const deep = [];
        for (const specifier of importPath.node.specifiers) {
          const isValueImport = specifier.type === "ImportSpecifier" && specifier.importKind !== "type";
          const source = isValueImport ? target(t.isIdentifier(specifier.imported) ? specifier.imported.name : specifier.imported.value) : undefined;
          if (source === undefined) {
            kept.push(specifier);
            continue;
          }
          deep.push(t.importDeclaration([t.importDefaultSpecifier(t.identifier(specifier.local.name))], t.stringLiteral(source)));
        }
        if (deep.length === 0) return;
        if (kept.length === 0) {
          importPath.replaceWithMultiple(deep);
          return;
        }
        importPath.node.specifiers = kept;
        importPath.insertAfter(deep);
      },
    },
  };
}

module.exports = (api) => {
  const shared = expoBabelConfig(api);
  return { ...shared, plugins: [...(shared.plugins ?? []), deepIconImports] };
};
