import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const row = (page: Page, text: string) =>
  page.locator(".q-row").filter({ hasText: text }).first();
const copied = (page: Page) => page.locator("body").getAttribute("data-copied");

test.beforeEach(async ({ page }) => {
  // Clipboard assertions run entirely in the disposable browser context.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(text: string) {
          document.body.dataset.copied = text;
        },
        async write(items: ClipboardItem[]) {
          const image = await items[0].getType("image/png");
          const bitmap = await createImageBitmap(image);
          document.body.dataset.size = bitmap.width + "x" + bitmap.height;
          bitmap.close();
        },
      },
    });
  });
  await page.goto("/");
  await expect(page.locator(".sc-swatch")).toBeVisible();
});

test("color, link tracking and plain text copy actions", async ({ page }) => {
  await page.locator(".sc-swatch").click();
  expect(await copied(page)).toBe("#6366F1");
  await page.getByTitle("Copy RGB", { exact: true }).click();
  expect(await copied(page)).toBe("rgb(99, 102, 241)");
  await expect(page.locator(".sc-contrasts")).toContainText("4.47:1");
  await page.getByTitle("Copy CSS variable").click();
  expect(await copied(page)).toBe("var(--color-indigo-500)");
  await row(page, "github.com/tauri-apps").click();
  await expect(page.locator(".sc-tracker")).toHaveCount(2);
  await button(page, "Copy clean URL").click();
  expect(await copied(page)).toBe(
    "https://github.com/tauri-apps/tauri?tab=readme",
  );
  await row(page, "Design review").click();
  await button(page, "snake_case").click();
  expect(await copied(page)).toBe("design_review_improve_keyboard_navigation");
});

test("JSON hierarchy, lossless formatting and both diff views", async ({
  page,
}) => {
  await row(page, "0.1.0").click();
  await page.locator(".sc-tree-branch").filter({ hasText: "features" }).click();
  await page
    .getByTitle("Copy path $.features.offline", { exact: true })
    .click();
  expect(await copied(page)).toBe("$.features.offline");
  await button(page, "Copy pretty").click();
  const pretty = (await copied(page))!;
  expect(JSON.parse(pretty).features.offline).toBe(true);
  expect(pretty).toContain("\n  ");
  await button(page, "Minify").click();
  expect(await copied(page)).toBe(JSON.stringify(JSON.parse(pretty)));
  await button(page, "Compare").click();
  await page
    .getByRole("dialog")
    .getByRole("button")
    .filter({ hasText: "0.2.0" })
    .click();
  await expect(
    page.locator(".sc-diff-row").first().locator(".sc-cell"),
  ).toHaveCount(2);
  await expect(page.locator(".sc-diff")).toContainText('"diff"');
  await button(page, "Unified").click();
  await expect(
    page.locator(".sc-diff-row").first().locator(".sc-cell"),
  ).toHaveCount(1);
  await button(page, "Copy patch").click();
  expect(await copied(page)).toContain('+    "diff": true');
  await page.getByTitle("Swap clips").click();
  await button(page, "Copy patch").click();
  expect(await copied(page)).toContain('-    "diff": true');
  await page.getByLabel("Format JSON").uncheck();
  await expect(page.locator(".sc-diff-row")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("syntax highlighting, schedules, conversions, Base64 and hidden JWT", async ({
  page,
}) => {
  await row(page, "groupBy").click();
  await expect(page.locator(".sc-code .hljs-keyword").first()).toHaveText(
    "const",
  );
  await row(page, "0 9 * * 1-5").click();
  await expect(page.locator(".sc-card")).toContainText("Monday through Friday");
  await expect(page.locator(".sc-card [lang=zh-CN]")).toContainText("星期");
  await expect(page.locator(".sc-field")).toHaveCount(5);
  await row(page, "256MB").click();
  await page.locator(".sc-math").click();
  expect(await copied(page)).toBe("0.256 GB");
  await row(page, "Q29weUV").click();
  await button(page, "Copy decoded").click();
  expect(await copied(page)).toBe("CopyEverything is offline.");
  await row(page, "Sensitive content").click();
  await expect(page.locator(".q-preview")).not.toContainText("HS256");
  await button(page, "Reveal").click();
  await expect(page.locator(".q-preview")).toContainText(
    "Signature unverified",
  );
  await button(page, "Copy payload").click();
  expect(JSON.parse((await copied(page))!).sub).toBe("demo");
  await button(page, "Hide").click();
  await expect(page.locator(".q-preview")).not.toContainText("HS256");
});

test("editor pixels, annotations, crop, history and both output paths", async ({
  page,
}) => {
  await row(page, "Screenshot").click();
  await button(page, "Edit image").click();
  const layer = page.locator(".sc-layer");
  await expect(layer).toBeVisible();
  const size = () =>
    layer.evaluate((el: HTMLCanvasElement) => [el.width, el.height]);
  const original = await size();
  expect(original).toEqual([960, 540]);
  const rect = (await layer.boundingBox())!;
  const x = rect.x + 40,
    y = rect.y + 40;
  await page.mouse.click(x, y);
  await expect(page.locator(".sc-loupe")).toBeVisible();
  expect(await copied(page)).toBe("#E5E6FF");
  for (const name of ["Box", "Brush", "Arrow", "Mosaic", "Crop"]) {
    await button(page, name).click();
    await page.mouse.move(x + 10, y + 10);
    await page.mouse.down();
    await page.mouse.move(x + 200, y + 120, { steps: 8 });
    await page.mouse.up();
  }
  const after = await size();
  expect(after[0]).toBeLessThan(original[0]);
  expect(after[1]).toBeLessThan(original[1]);
  await page.getByTitle("Undo", { exact: true }).click();
  expect(await size()).toEqual(original);
  await page.getByTitle("Redo", { exact: true }).click();
  expect(await size()).toEqual(after);
  await button(page, "Copy image").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-size",
    after.join("x"),
  );
  await button(page, "Save as new clip").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row(page, "Edited image")).toBeVisible();
});
