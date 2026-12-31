import { expect, it } from "vitest";
import { translator } from "./i18n";
import { localizedMessage } from "./messages";

it("explains native copy-only fallback and the permission in each language", () => {
  const message =
    "Copied! Grant Accessibility permission for 1-click auto-paste.";
  expect(localizedMessage(message, translator("en"))).toBe(message);
  expect(localizedMessage(message, translator("zh-CN"))).toMatch(
    /已复制到剪贴板.*辅助功能/,
  );
  expect(localizedMessage(message, translator("zh-TW"))).toMatch(
    /已複製到剪貼簿.*輔助使用/,
  );
});

it("translates native and mock errors without losing diagnostic details", () => {
  const t = translator("zh-TW");
  expect(localizedMessage(new Error("Clip expired"), t)).toBe("記錄已過期");
  expect(localizedMessage("Error: Clip expired", t)).toBe("記錄已過期");
  expect(
    localizedMessage(
      "Shortcut unavailable. Try another combination. (OS 42)",
      t,
    ),
  ).toMatch(/快速鍵.*OS 42/);
  expect(localizedMessage("OS 42: example", t)).toBe("OS 42: example");
});
