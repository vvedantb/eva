function shellSingleQuoteEscape(value: string): string {
  return value.replace(/'/g, `'\\''`);
}

export function formatEnvFile(vars: Record<string, string>): string {
  const keys = Object.keys(vars);
  if (keys.length === 0) return "";
  return (
    keys
      .map((key) => `${key}='${shellSingleQuoteEscape(vars[key] ?? "")}'`)
      .join("\n") + "\n"
  );
}
