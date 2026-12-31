import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const openSettings = async (page: Page) => {
  await page.keyboard.press("Control+,");
  await expect(page.getByRole("dialog")).toBeVisible();
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(text: string) {
          document.body.dataset.copied = text;
        },
      },
    });
  });
  await page.goto("/");
  await expect(page.locator(".sc-swatch")).toBeVisible();
});

test("preview and cancel, then apply all three languages without reloading or changing the selected clip", async ({
  page,
}) => {
  await page.keyboard.press("ArrowDown");
  const current = page.locator('.q-row[aria-selected="true"]');
  await expect(current).toContainText("0.1.0");
  const initial = await current.locator(".q-title > div").allTextContents();
  await openSettings(page);
  await button(page, "简体中文").click();
  await expect(page.getByRole("dialog", { name: "设置" })).toHaveAttribute(
    "lang",
    "zh-CN",
  );
  await button(page, "取消").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(button(page, "Quick Bar")).toBeVisible();
  await openSettings(page);
  await expect(button(page, "English")).toHaveAttribute("aria-pressed", "true");
  await button(page, "简体中文").click();
  await button(page, "保存更改").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByRole("status")).toHaveText("设置已保存");
  await expect(
    page.getByRole("searchbox", { name: "搜索剪贴板历史记录" }),
  ).toBeVisible();
  await expect(current).toContainText("0.1.0");
  await button(page, "格式化复制").click();
  expect(
    JSON.parse((await page.locator("body").getAttribute("data-copied"))!)
      .version,
  ).toBe("0.1.0");
  await expect(page.getByRole("status")).toContainText("已复制到剪贴板");
  await openSettings(page);
  await button(page, "繁體中文").click();
  await button(page, "隱私權").click();
  await expect(page.getByText("忽略的應用程式")).toBeVisible();
  await button(page, "儲存空間").click();
  await expect(button(page, "匯出備份 (JSON)")).toBeVisible();
  await button(page, "快速鍵").click();
  await page.getByPlaceholder("搜尋快速鍵…").fill("畫布");
  await expect(page.locator(".key-row").first()).toContainText(
    "切換快捷列與畫布",
  );
  await button(page, "儲存變更").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-TW");
  await expect(button(page, "格式化後複製")).toBeVisible();
  await expect(current).toContainText("0.1.0");
  expect(await current.locator(".q-title > div").allTextContents()).toEqual(
    initial,
  );
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("已複製到剪貼簿");
  await page.reload();
  await expect(
    page.getByRole("searchbox", { name: "搜尋剪貼簿歷史記錄" }),
  ).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByTitle("新增便箋")).toBeVisible();
  await openSettings(page);
  await expect(button(page, "繁體中文")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(page, "English").click();
  await button(page, "Save changes").click();
  await expect(page.getByTitle("New note")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("a pre-language profile keeps its history and other settings across upgrade", async ({
  page,
}) => {
  const previous = await page.evaluate(() => {
    const key = "clipbench_mock_v1";
    const db = JSON.parse(localStorage.getItem(key)!);
    delete db.settings.language;
    db.settings.paused = true;
    db.settings.ignoredApps = ["Private Custom Tool"];
    localStorage.setItem(key, JSON.stringify(db));
    return db.items.map((i: { id: string }) => i.id);
  });
  await page.reload();
  await expect(page.getByTitle("Resume recording")).toBeVisible();
  await openSettings(page);
  await button(page, "简体中文").click();
  await button(page, "保存更改").click();
  await expect(page.getByTitle("恢复记录")).toBeVisible();
  await page.reload();
  await expect(page.getByTitle("恢复记录")).toBeVisible();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("clipbench_mock_v1")!),
  );
  expect(saved.settings.language).toBe("zh-CN");
  expect(saved.settings.ignoredApps).toEqual(["Private Custom Tool"]);
  expect(saved.items.map((i: { id: string }) => i.id)).toEqual(previous);
});

test("CopyEverything branding fits the smallest desktop window in all languages", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 520 });
  await expect(page).toHaveTitle("CopyEverything");
  for (const [language, shortcuts, toggle, save] of [
    ["English", "Shortcuts", "Toggle CopyEverything", "Save changes"],
    ["简体中文", "快捷键", "显示或隐藏 CopyEverything", "保存更改"],
    ["繁體中文", "快速鍵", "顯示或隱藏 CopyEverything", "儲存變更"],
  ]) {
    await openSettings(page);
    await button(page, language).click();
    await button(page, shortcuts).click();
    await expect(button(page, toggle)).toBeVisible();
    await button(page, save).click();
    const brand = page.locator(".brand");
    await expect(brand).toHaveText("CopyEverything");
    const box = await brand.boundingBox();
    const modes = await page.locator(".top nav").boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(modes!.x + 1);
    expect(
      await page
        .locator(".brand img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    ).toBeGreaterThan(0);
  }
});
