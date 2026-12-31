import Color from "colorjs.io";
import colors from "tailwindcss/colors";

const hexByte = (channel: number) =>
  Math.round(channel * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
const hex = (c: Color) =>
  "#" + c.coords.map(hexByte).join("") + (c.alpha < 1 ? hexByte(c.alpha) : "");
function contrast(c: Color, background: string) {
  const matte = new Color(background);
  const channels = [...c.coords] as [number, number, number];
  for (let i = 0; i < 3; i++)
    channels[i] = channels[i] * c.alpha + matte.coords[i] * (1 - c.alpha);
  return new Color("srgb", channels).contrastWCAG21(matte);
}

// Color.js also accepts embedded tokens in invalid functions. Check the outer CSS grammar first.
const value = "[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?";
const channel = value + "%?";
const angle = value + "(?:deg|rad|grad|turn)?";
function validColor(text: string) {
  if (/^#(?:[a-f\d]{3}|[a-f\d]{6}|[a-f\d]{8})$/i.test(text)) return true;
  const match = /^(rgba?|hsla?|oklch)\(([^()]+)\)$/i.exec(text);
  if (!match) return false;
  const model = match[1].toLowerCase(),
    legacy = match[2].includes(",");
  if (legacy && model === "oklch") return false;
  const channels =
    model === "oklch"
      ? [channel, channel, angle]
      : model.startsWith("hsl")
        ? [angle, value + "%", value + "%"]
        : [channel, channel, channel];
  const sep = legacy ? "\\s*,\\s*" : "\\s+";
  const alpha = legacy ? sep : "\\s*/\\s*";
  return new RegExp(
    "^" + channels.join(sep) + "(?:" + alpha + channel + ")?$",
    "i",
  ).test(match[2].trim());
}
export function parseColor(text: string) {
  if (text.length > 160 || !validColor(text)) return null;
  try {
    const source = new Color(text);
    if (
      !source.coords.every((n) => Number.isFinite(+n)) ||
      !Number.isFinite(+source.alpha)
    )
      return null;
    source.alpha = Math.min(1, Math.max(0, source.alpha));
    const c = source.to("srgb").toGamut({ method: "clip" });
    if (!c.coords.every((n) => Number.isFinite(+n))) return null;
    const channels = c.coords.map((n) => Math.round(n * 255));
    const rgb =
      c.alpha < 1
        ? "rgba(" +
          channels.join(", ") +
          ", " +
          Number(c.alpha.toFixed(4)) +
          ")"
        : "rgb(" + channels.join(", ") + ")";
    return {
      hex: hex(c),
      rgb,
      hsl: c.to("hsl").toString({ precision: 4 }).replace("none", "0"),
      oklch: source.to("oklch").toString({ precision: 4 }).replace("none", "0"),
      onWhite: contrast(c, "#FFFFFF"),
      onBlack: contrast(c, "#09090B"),
    };
  } catch {
    return null;
  }
}

let palette: { name: string; color: Color }[] | undefined;
export function nearestTailwind(text: string) {
  if (!palette) {
    palette = [
      { name: "black", color: new Color("#000") },
      { name: "white", color: new Color("#FFF") },
    ];
    for (const [family, colorset] of Object.entries(colors)) {
      if (typeof colorset !== "object") continue;
      for (const [shade, c] of Object.entries(colorset)) {
        palette.push({
          name: family + "-" + shade,
          color: new Color(String(c)),
        });
      }
    }
  }
  const color = new Color(text);
  let distance = Infinity,
    best = palette[0];
  for (const swatch of palette) {
    const d = color.deltaEOK(swatch.color);
    if (d < distance) {
      best = swatch;
      distance = d;
    }
  }
  return {
    name: best.name,
    hex: hex(best.color.to("srgb").toGamut({ method: "clip" })),
  };
}
