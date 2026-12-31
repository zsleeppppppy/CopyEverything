const languages = [
  [
    "Rust",
    /(?:pub\s+)?fn\s+\w+\s*\(|\blet\s+mut\s+\w+|\b(?:println|format)!\(|^use\s+\w+::/m,
  ],
  [
    "Python",
    /^[ \t]*(?:def\s+\w+\s*\(|(?:from\s+[\w.]+\s+)?import\s+[\w.]+[ \t]*$|print\s*\(|if\s+__name__\s*==|for\s+\w+\s+in\s+.+:)/m,
  ],
  [
    "SQL",
    /^(?:SELECT\s+\S.*?\bFROM\s+|INSERT\s+INTO\s+|DELETE\s+FROM\s+|CREATE\s+(?:TABLE|INDEX)\s+|UPDATE\s+\S+\s+SET\s+|SELECT\s+\S.*;)/is,
  ],
  [
    "Shell",
    /^(?:#!.*\b(?:ba|z|fi)?sh\b|\$\s+\S+|(?:sudo|curl|wget|chmod|mkdir|npm|pnpm|git|cargo|echo)\s+\S+|export\s+\w+=)/m,
  ],
  ["HTML", /^<(?:!doctype\s+html|[a-z][\w:-]*\b[^>]*>)/i],
  [
    "TypeScript",
    /\b(?:interface\s+\w+\s*\{|type\s+\w+\s*=|(?:let|const|var)\s+\w+\s*:)|\(\w+\s*:\s*\w+\)/,
  ],
  [
    "JavaScript",
    /\b(?:function\s*\w*\s*\(|(?:let|const|var)\s+\w+\s*=|(?:import|export)\s+.*\bfrom\s+|console\.\w+\()|=>\s*[({\w]/,
  ],
  ["CSS", /^[.#:@\w*\[-][^{}]*\{\s*[\w-]+\s*:[^{}]+\}/],
] as const;
export function parseCode(input: string) {
  const sample = input.slice(0, 4096);
  const match = languages.find(([, pattern]) => pattern.test(sample));
  return match
    ? { language: match[0], lines: input.split(/\r\n?|\n/).length }
    : null;
}
