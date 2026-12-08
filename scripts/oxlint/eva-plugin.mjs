const MANUAL_MEMO_HOOKS = new Set(["useMemo", "useCallback"]);

const noManualMemo = {
  meta: {
    type: "problem",
    messages: {
      banned:
        'React Compiler memoises for you, so remove {{name}}. Only a file that opts out with "use no memo" may memoise by hand.',
    },
  },
  create(context) {
    const found = [];
    let optedOut = false;
    return {
      ExpressionStatement(node) {
        if (node.directive === "use no memo") optedOut = true;
      },
      ImportDeclaration(node) {
        if (node.source.value !== "react") return;
        for (const specifier of node.specifiers) {
          if (
            specifier.type === "ImportSpecifier" &&
            MANUAL_MEMO_HOOKS.has(specifier.imported.name)
          ) {
            found.push({ node: specifier, name: specifier.imported.name });
          }
        }
      },
      MemberExpression(node) {
        if (
          node.object.type === "Identifier" &&
          node.object.name === "React" &&
          node.property.type === "Identifier" &&
          MANUAL_MEMO_HOOKS.has(node.property.name)
        ) {
          found.push({ node, name: node.property.name });
        }
      },
      "Program:exit"() {
        if (optedOut) return;
        for (const { node, name } of found) {
          context.report({ node, messageId: "banned", data: { name } });
        }
      },
    };
  },
};

export default {
  meta: { name: "eva" },
  rules: { "no-manual-memo": noManualMemo },
};
