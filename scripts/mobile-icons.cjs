const { createRequire } = require("node:module");
const { readFileSync } = require("node:fs");
const { join, dirname } = require("node:path");

module.exports = function mobileIcons({ types: t }, { appDir }) {
  const resolve = createRequire(join(appDir, "package.json")).resolve;
  const tabler = "@tabler/icons-react-native";
  let icons;
  function iconPath(source, name) {
    if (source === "@expo/vector-icons" && name === "MaterialIcons") {
      return source + "/MaterialIcons";
    }
    if (source !== tabler) return;
    if (!icons) {
      icons = new Map();
      const barrel = join(dirname(resolve(tabler)), "../esm/tabler-icons-react-native.mjs");
      const exports = readFileSync(barrel, "utf8");
      for (const [, names, file] of exports.matchAll(/export \{ ([^}]+) \} from ['"]\.\/icons\/(Icon\w+)\.mjs['"]/g)) {
        for (const [, alias] of names.matchAll(/default as (Icon\w+)/g)) icons.set(alias, file);
      }
    }
    const file = icons.get(name);
    return file && tabler + "/" + file;
  }
  return {
    visitor: {
      ImportDeclaration(path) {
        const { source, specifiers, importKind } = path.node;
        if (importKind === "type" || !specifiers.length || (source.value !== tabler && source.value !== "@expo/vector-icons")) return;
        const imports = [];
        for (const spec of specifiers) {
          if (!t.isImportSpecifier(spec)) return;
          if (spec.importKind === "type") continue;
          const target = iconPath(source.value, spec.imported.name);
          if (!target) return;
          imports.push(t.importDeclaration([t.importDefaultSpecifier(spec.local)], t.stringLiteral(target)));
        }
        if (imports.length) path.replaceWithMultiple(imports);
      },
    },
  };
};
