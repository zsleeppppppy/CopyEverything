import { decodeUTF8, MAX_BYTES } from "./base64";

function decodePart(part: string) {
  const text = decodeUTF8(part.replace(/-/g, "+").replace(/_/g, "/"));
  const data: unknown = JSON.parse(text);
  if (data && typeof data === "object" && !Array.isArray(data))
    return { data: data as Record<string, unknown>, text };
  return null;
}

export function parseJWT(content: string) {
  if (content.length > MAX_BYTES || !content.includes(".")) return null;
  const parts = content.replace(/^Bearer\s+/i, "").split(".", 4);
  if (
    parts.length !== 3 ||
    !parts.every((p) => /^[a-zA-Z0-9_-]+$/.test(p) && p.length % 4 !== 1)
  )
    return null;
  try {
    const header = decodePart(parts[0]),
      payload = decodePart(parts[1]);
    if (
      !header ||
      typeof header.data.alg !== "string" ||
      !header.data.alg ||
      !payload
    )
      return null;
    const { exp, iat, nbf } = payload.data;
    const date = (n: unknown) =>
      typeof n === "number" && Math.abs(n) <= 8.64e12 ? n * 1000 : null;
    if ([exp, iat, nbf].some((n) => n !== undefined && date(n) === null))
      return null;
    return {
      header: header.text,
      payload: payload.text,
      expires: date(exp),
      issued: date(iat),
      validFrom: date(nbf),
      algorithm: header.data.alg,
    };
  } catch {
    return null;
  }
}
