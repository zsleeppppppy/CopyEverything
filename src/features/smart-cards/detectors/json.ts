import { MAX_BYTES } from "./base64";

export function parseJSON(content: string) {
  if (
    content.length > MAX_BYTES ||
    !/^[{\[]/.test(content) ||
    new TextEncoder().encode(content).length > MAX_BYTES
  )
    return null;
  try {
    const value: unknown = JSON.parse(content);
    return { value };
  } catch {
    return null;
  }
}

/** Copy exact number and string tokens, including 64-bit identifiers and escaped unicode. */
export function formatJSON(valid: string, pretty = true) {
  const tokens =
    valid.match(/"(?:[^"\\]|\\.)*"|[^"\s{}\[\],:]+|[{}\[\],:]/g) ?? [];
  if (!pretty) return tokens.join("");
  let depth = 0;
  const newline = () => "\n" + "  ".repeat(Math.min(48, depth));
  let result = "";
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    switch (token) {
      case "{":
      case "[":
        result += token;
        if (tokens[i + 1] === "}" || tokens[i + 1] === "]")
          result += tokens[++i];
        else {
          depth++;
          result += newline();
        }
        break;
      case "}":
      case "]":
        depth--;
        result += newline() + token;
        break;
      case ",":
        result += "," + newline();
        break;
      case ":":
        result += ": ";
        break;
      default:
        result += token;
    }
  }
  return result;
}
