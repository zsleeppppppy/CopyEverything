import type { DetectedType } from "@/types/clip";
import { parseBase64 } from "./detectors/base64";
import { parseCode } from "./detectors/code";
import { parseColor } from "./detectors/color";
import { parseCron } from "./detectors/cron";
import { parseJSON } from "./detectors/json";
import { parseJWT } from "./detectors/jwt";
import { parseMath } from "./detectors/math";
import { parsePlain } from "./detectors/plain";
import { parseTimestamp } from "./detectors/timestamp";
import { parseURL } from "./detectors/url";

function detector<T extends DetectedType, M extends Record<string, unknown>>(
  type: T,
  priority: number,
  parse: (content: string) => M | null,
) {
  return {
    type,
    priority,
    detect(content: string) {
      const meta = parse(content);
      return meta === null
        ? null
        : { type, confidence: type === "code" ? 0.8 : 1, meta };
    },
  };
}

const builtins = [
  detector("jwt", 100, parseJWT),
  detector("color", 95, parseColor),
  detector("json", 90, parseJSON),
  detector("url", 85, parseURL),
  detector("timestamp", 80, parseTimestamp),
  detector("cron", 75, parseCron),
  detector("math", 70, parseMath),
  detector("base64", 65, parseBase64),
  detector("code", 50, parseCode),
  detector("plain", 0, parsePlain),
] as const;
export type DetectionResult = NonNullable<
  ReturnType<(typeof builtins)[number]["detect"]>
>;
export interface SmartDetector {
  type: DetectedType;
  priority: number;
  detect(content: string): DetectionResult | null;
}
const detectors: SmartDetector[] = [];
export function registerDetector(plugin: SmartDetector) {
  detectors.push(plugin);
  detectors.sort((a, b) => b.priority - a.priority);
}
builtins.forEach(registerDetector);
export function detectContentType(content: string): DetectionResult {
  const trimmed = content.trim();
  for (const plugin of detectors) {
    const result = plugin.detect(plugin.type === "plain" ? content : trimmed);
    if (result) return result;
  }
  return { type: "plain", confidence: 1, meta: parsePlain(content) };
}
