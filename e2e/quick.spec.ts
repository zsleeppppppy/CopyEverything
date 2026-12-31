import { test, expect, type Page } from "@playwright/test";

const search = (page: Page) =>
  page.getByRole("searchbox", { name: "Search clipboard history" });
const selected = (page: Page) => page.locator('.q-row[aria-selected="true"]');
const paste = (page: Page, value: string) =>
  page.evaluate((text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    window.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, cancelable: true }),
    );
  }, value);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(s: string) {
          document.body.dataset.clip = s;
        },
      },
    });
  });
  await page.goto("/");
  await expect(selected(page)).toContainText("#6366F1");
});

test("keyboard selection, paste, pin, undo and modal focus", async ({
  page,
}) => {
  await page.keyboard.press("ArrowDown");
  await expect(selected(page)).toContainText("0.1.0");
  await page.keyboard.press("Enter");
  await expect(page.locator("body")).toHaveAttribute(
    "data-clip",
    /CopyEverything/,
  );
  await page.keyboard.press("Control+1");
  await expect(page.locator("body")).toHaveAttribute("data-clip", "#6366F1");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Shift+Enter");
  await expect(page.getByRole("status")).toContainText("Copied");
  await page.keyboard.press("Control+p");
  await expect(page.getByTitle("Pin clip", { exact: true })).toBeVisible();
  await page.keyboard.press("Control+Backspace");
  await expect(page.locator(".q-row")).toHaveCount(17);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".q-row")).toHaveCount(18);
  await page.keyboard.press("Control+k");
  await expect(search(page)).toBeFocused();
  await search(page).fill("jtb");
  await expect(page.locator(".q-row").first()).toContainText("剪贴板");
  await expect(selected(page)).toContainText("剪贴板");
  await page.keyboard.press("Escape");
  await expect(search(page)).toHaveValue("");
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog")).toContainText("Switch Quick Bar");
  await page.keyboard.press("Tab");
  await expect(page.locator(".qb")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("browser clipboard dedup, masking, pause and reload", async ({ page }) => {
  await paste(page, "offline paste sample");
  await paste(page, "offline paste sample");
  await expect(page.locator(".q-row")).toHaveCount(19);
  await page.getByTitle("Pause recording").click();
  await expect(page.getByTitle("Resume recording")).toBeVisible();
  await paste(page, "ignore this");
  await page.reload();
  await expect(page.locator(".q-row")).toHaveCount(19);
  await expect(page.locator("body")).not.toContainText("ignore this");
  await page.getByTitle("Resume recording").click();
  await expect(page.getByTitle("Pause recording")).toBeVisible();
  const secret = "sk-" + "a".repeat(24);
  await paste(page, secret);
  await expect(selected(page)).toContainText("Sensitive content");
  await expect(page.locator("body")).not.toContainText(secret);
  await expect(page.locator(".protected")).toContainText("Burns in");
  await page.getByText("Reveal", { exact: true }).click();
  await expect(page.locator(".q-preview")).toContainText(secret);
  await page.getByText("Hide", { exact: true }).click();
  await expect(page.locator("body")).not.toContainText(secret);
});

test("filter, theme persistence, offline export and protected cleanup", async ({
  page,
}) => {
  await page.getByLabel("Source app").selectOption("Figma");
  await expect(page.locator(".q-row")).toHaveCount(2);
  await page.getByRole("button", { name: "Pinned", exact: true }).click();
  await expect(page.locator(".q-row")).toHaveCount(1);
  await page.keyboard.press("Control+,");
  await page.getByRole("button", { name: "light", exact: true }).click();
  await page.getByText("Save changes").click();
  await page.reload();
  await expect(page.locator("html")).not.toHaveClass("dark");
  await page.keyboard.press("Control+,");
  await page.getByRole("button", { name: "Storage" }).click();
  await page.getByText("Export backup (JSON)").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export", exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("CopyEverything-backup.json");
  await page.getByText("Clear unpinned history", { exact: true }).click();
  await page.getByText("Clear history", { exact: true }).click();
  await expect(page.locator(".q-row")).toHaveCount(2);
});
