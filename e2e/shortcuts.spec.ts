import { test, expect, type Page } from "@playwright/test";

const picker = (page: Page) => page.locator("dialog.shortcut-picker");
const byName = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const key = (page: Page, code: string) =>
  picker(page)
    .locator('[data-key="' + code + '"]')
    .first();
const row = (page: Page, action: string) =>
  page.locator('.key-row[data-action="' + action + '"]');
const readSettings = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem("clipbench_mock_v1")!).settings,
  );
const open = (page: Page) => page.keyboard.press("Control+,");
async function assign(page: Page, action: string, combo: string) {
  await row(page, action).click();
  await page.keyboard.press(combo);
  await byName(page, "Use shortcut").click();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(value: string) {
          document.body.dataset.copied = value;
        },
      },
    });
  });
  await page.goto("/");
  await expect(page.locator(".sc-swatch")).toBeVisible();
});

test("choose a global chord with clicks, preview, cancel, save and reset", async ({
  page,
}) => {
  const original = await readSettings(page);
  await open(page);
  await byName(page, "Global shortcut").click();
  for (const code of ["V", "CommandOrControl", "Shift"])
    await expect(key(page, code)).toHaveAttribute("aria-pressed", "true");
  await key(page, "Shift").click();
  await expect(picker(page)).toContainText("Reserved for pasting");
  await key(page, "P").click();
  await expect(picker(page)).toContainText("Pin or unpin");
  await expect(byName(page, "Use shortcut")).toBeDisabled();
  await byName(page, "Clear keys").click();
  await key(page, "J").click();
  await expect(byName(page, "Use shortcut")).toBeDisabled();
  await key(page, "Alt").click();
  await key(page, "Shift").click();
  await expect(key(page, "V")).toHaveAttribute("aria-pressed", "false");
  await byName(page, "Use shortcut").click();
  await expect(byName(page, "Global shortcut")).toContainText("J");
  await byName(page, "Shortcuts").click();
  await expect(row(page, "toggle")).toContainText("J");
  await row(page, "toggle").click();
  await key(page, "U").click();
  await page.keyboard.press("Escape");
  await expect(row(page, "toggle")).toContainText("J");
  expect(await readSettings(page)).toEqual(original);
  await byName(page, "Save changes").click();
  await page.reload();
  await expect(page.locator(".sc-swatch")).toBeVisible();
  expect((await readSettings(page)).shortcut).toBe("Shift+Alt+J");
  await open(page);
  await byName(page, "Global shortcut").click();
  await expect(key(page, "J")).toHaveAttribute("aria-pressed", "true");
  await byName(page, "Restore default").click();
  await byName(page, "Use shortcut").click();
  await byName(page, "Save changes").click();
  expect(await readSettings(page)).toEqual(original);
});

test("conflict detection uses unsaved keys while recording the live global chord", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 520 });
  const before = await readSettings(page);
  await open(page);
  await byName(page, "Shortcuts").click();
  await assign(page, "toggle", "Control+Shift+u");
  await row(page, "next").click();
  await page.keyboard.press("Control+Shift+u");
  await expect(picker(page)).toContainText("Toggle CopyEverything");
  await expect(byName(page, "Use shortcut")).toBeDisabled();
  await page.evaluate(() =>
    window.dispatchEvent(new Event("shortcut-recorded")),
  );
  await expect(key(page, "V")).toHaveAttribute("aria-pressed", "true");
  await expect(byName(page, "Use shortcut")).toBeEnabled();
  await byName(page, "Use shortcut").click();
  await byName(page, "Cancel").click();
  expect(await readSettings(page)).toEqual(before);
  await expect(page.locator(".qb")).toBeVisible();
});

test("keyboard changes reach Quick Bar, canvas, hints and reset after reload", async ({
  page,
}) => {
  await open(page);
  await byName(page, "Shortcuts").click();
  await assign(page, "switchMode", "F6");
  await assign(page, "next", "F7");
  await assign(page, "paste1", "F8");
  await assign(page, "canvasUndo", "F7");
  await byName(page, "Save changes").click();
  await page.reload();
  await expect(page.locator(".q-status")).toContainText("F7");
  const selected = page.locator('.q-row[aria-selected="true"]');
  await page.keyboard.press("ArrowDown");
  await expect(selected).toContainText("#6366F1");
  await page.keyboard.press("F7");
  await expect(selected).toContainText("0.1.0");
  await page.keyboard.press("F8");
  await expect(page.locator("body")).toHaveAttribute("data-copied", "#6366F1");
  await page.keyboard.press("Tab");
  await expect(page.locator(".qb")).toBeVisible();
  await page.keyboard.press("F6");
  const stage = page.locator(".cv-stage");
  await expect(stage).toBeVisible();
  await page
    .locator(".cv-tile")
    .first()
    .dragTo(stage, { targetPosition: { x: 80, y: 110 } });
  await expect(page.locator(".cv-node")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".cv-node")).toHaveCount(1);
  await page.keyboard.press("F7");
  await expect(page.locator(".cv-node")).toHaveCount(0);
  await open(page);
  await byName(page, "Shortcuts").click();
  await byName(page, "Reset all").click();
  await byName(page, "Save changes").click();
  await page.keyboard.press("Tab");
  await expect(page.locator(".q-status")).toContainText("↓");
  expect((await readSettings(page)).keybindings).toEqual({});
});

test("old profiles keep their custom global shortcut and both Chinese picker translations", async ({
  page,
}) => {
  await page.evaluate(() => {
    const k = "clipbench_mock_v1",
      db = JSON.parse(localStorage.getItem(k)!);
    delete db.settings.keybindings;
    db.settings.shortcut = "Alt+Shift+Space";
    db.settings.theme = "light";
    localStorage.setItem(k, JSON.stringify(db));
  });
  await page.reload();
  await expect(page.locator(".sc-swatch")).toBeVisible();
  await open(page);
  await byName(page, "简体中文").click();
  await byName(page, "全局快捷键").click();
  await expect(picker(page)).toHaveAccessibleName("自定义快捷键");
  await expect(key(page, "Space")).toHaveAttribute("aria-pressed", "true");
  await picker(page).getByRole("button", { name: "取消" }).click();
  await byName(page, "繁體中文").click();
  await byName(page, "快速鍵").click();
  await row(page, "pin").click();
  await expect(picker(page)).toHaveAccessibleName("自訂快速鍵");
  await key(page, "K").click();
  await expect(picker(page)).toContainText("搜尋剪貼簿歷史");
  await page.keyboard.press("Escape");
  await byName(page, "儲存變更").click();
  expect((await readSettings(page)).shortcut).toBe("Alt+Shift+Space");
});

test("keyboard-only editing, one tab stop for the keys, Enter accepts a recorded chord", async ({
  page,
}) => {
  await open(page);
  await byName(page, "Global shortcut").click();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(key(page, "Escape")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(key(page, "F1")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(key(page, "F1")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Tab");
  await expect(byName(page, "Restore default")).toBeFocused();
  await page.keyboard.press("Alt+Shift+KeyY");
  await page.keyboard.press("Enter");
  await expect(byName(page, "Global shortcut")).toContainText("Y");
  await byName(page, "Save changes").click();
  expect((await readSettings(page)).shortcut).toBe("Shift+Alt+Y");
});
