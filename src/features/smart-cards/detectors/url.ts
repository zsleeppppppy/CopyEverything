const trackingKeys = new Set([
  "spm",
  "vd_source",
  "fbclid",
  "gclid",
  "igshid",
  "si",
  "ref",
  "yclid",
  "mc_cid",
  "mc_eid",
  "_hsenc",
  "share_token",
  "msclkid",
  "dclid",
  "gbraid",
  "wbraid",
]);
export function parseURL(text: string) {
  if (
    text.length > 65536 ||
    !/^https?:\/\/[^/\s?#]/i.test(text) ||
    /[\s\\]/.test(text)
  )
    return null;
  try {
    const { host, protocol, pathname, hash } = new URL(text);
    const fragment = text.indexOf("#");
    const root = fragment < 0 ? text : text.slice(0, fragment);
    const at = root.indexOf("?");
    const query = at < 0 ? "" : root.slice(at + 1);
    // Preserve untouched parameters byte-for-byte, including repeated fields and %20.
    const params = query
      ? query.split("&").map((raw) => {
          const [key = "", value = ""] =
            new URLSearchParams("&" + raw).entries().next().value ?? [];
          const name = key.toLowerCase();
          return {
            raw,
            key,
            value,
            tracker: name.startsWith("utm_") || trackingKeys.has(name),
          };
        })
      : [];
    const kept = params.filter((p) => !p.tracker);
    const removedCount = params.length - kept.length;
    const clean = removedCount
      ? root.slice(0, at) +
        (kept.length ? "?" + kept.map((p) => p.raw).join("&") : "") +
        (fragment < 0 ? "" : text.slice(fragment))
      : text;
    return {
      host,
      protocol,
      path: pathname,
      hash,
      params,
      clean,
      removedCount,
    };
  } catch {
    return null;
  }
}
