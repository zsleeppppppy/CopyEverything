import { localizedMessage } from "@/lib/messages";
import type { Translator } from "@/lib/i18n";
import type { transformations } from "../detectors/plain";

export function mathHint(hint: string, t: Translator) {
  switch (hint) {
    case "Decimal · 1 GB = 1,000 MB":
      return t(hint, "十进制 · 1 GB = 1,000 MB", "十進位 · 1 GB = 1,000 MB");
    case "Binary · 1 GiB = 1,024 MiB":
      return t(
        hint,
        "二进制 · 1 GiB = 1,024 MiB",
        "二進位 · 1 GiB = 1,024 MiB",
      );
    case "16 px per rem":
      return t(hint, "1 rem = 16 px", "1 rem = 16 px");
    case "Temperature":
      return t(hint, "温度换算", "溫度換算");
    case "Result":
      return t(hint, "计算结果", "計算結果");
    case "Angles in radians":
      return t(hint, "角度单位为弧度", "角度單位為弧度");
    default:
      return hint;
  }
}

export function transformationLabels(
  t: Translator,
): Record<keyof typeof transformations, string> {
  return {
    UPPER: t("UPPER", "大写", "大寫"),
    lower: t("lower", "小写", "小寫"),
    camelCase: t("camelCase", "小驼峰", "小駝峰"),
    snake_case: t("snake_case", "下划线", "底線命名"),
    "Trim lines": t("Trim lines", "去除行首尾空白", "移除行首尾空白"),
    "Dedupe lines": t("Dedupe lines", "去除重复行", "移除重複行"),
    "Sort lines": t("Sort lines", "按行排序", "逐行排序"),
  };
}

export function lineCount(count: number, t: Translator) {
  return t(
    count + (count === 1 ? " line" : " lines"),
    count + " 行",
    count + " 行",
  );
}

export function actionError(error: unknown, t: Translator) {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return t(
      String(error),
      "无法写入剪贴板，请检查访问权限。",
      "無法寫入剪貼簿，請檢查存取權限。",
    );
  }
  return localizedMessage(error, t);
}
