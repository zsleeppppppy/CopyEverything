export const MAX_BYTES = 512 * 1024;

export function decodeUTF8(text: string) {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function parseBase64(content: string) {
  if (
    content.length < 16 ||
    content.length > MAX_BYTES ||
    content.length % 4 === 1 ||
    !/^[a-zA-Z0-9+/]+={0,2}$/.test(content)
  )
    return null;
  try {
    const decoded = decodeUTF8(content);
    let printable = 0,
      total = 0;
    for (const c of decoded) {
      if (!/[\p{Cc}\p{Cf}]/u.test(c) || /[\t\r\n]/.test(c)) printable++;
      total++;
    }
    return total && printable / total >= 0.9 ? { decoded } : null;
  } catch {
    return null;
  }
}
