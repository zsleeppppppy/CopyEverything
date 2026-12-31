import { expect, test, type Page, type Locator } from "@playwright/test";

async function open(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Canvas", exact: true }).click();
  await expect(page.locator(".cv-stage")).toBeVisible();
}

async function drag(page: Page, from: Locator, dx: number, dy: number) {
  const box = await from.boundingBox();
  if (!box) throw Error("Missing drag handle");
  const x = box.x + 12,
    y = box.y + 12;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 760 });
  // Keep the host clipboard intact even while testing image and Markdown copies.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(value: string) {
          document.body.dataset.markdown = value;
        },
        async write(items: ClipboardItem[]) {
          const image = await items[0].getType("image/png");
          const bitmap = await createImageBitmap(image);
          document.body.dataset.png = bitmap.width + "x" + bitmap.height;
          bitmap.close();
        },
      },
    });
  });
  await open(page);
});

test("drag in clips, connect cards, marquee, export and move a group", async ({
  page,
}) => {
  const stage = page.locator(".cv-stage");
  const tiles = page.locator(".cv-tile");
  const nodes = page.locator(".cv-node");
  await tiles.nth(0).dragTo(stage, { targetPosition: { x: 80, y: 110 } });
  await tiles.nth(1).dragTo(stage, { targetPosition: { x: 480, y: 150 } });
  await expect(nodes).toHaveCount(2);
  await expect(nodes.first().locator(".sc-swatch")).toBeVisible();
  await expect(nodes.last().locator(".sc-json")).toBeVisible();
  await nodes
    .first()
    .locator(".cv-port")
    .dragTo(nodes.last(), { targetPosition: { x: 15, y: 90 } });
  await expect(page.locator(".cv-link-hit")).toHaveCount(1);
  const rect = await stage.boundingBox();
  if (!rect) throw Error("Missing canvas");
  await page.mouse.move(rect.x + 30, rect.y + 75);
  await page.mouse.down();
  await page.mouse.move(rect.x + 815, rect.y + 465, { steps: 7 });
  await page.mouse.up();
  await expect(page.locator(".cv-node.is-selected")).toHaveCount(2);
  await page.getByTitle("Copy as Markdown").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-markdown",
    /Color.*#6366F1[\s\S]*json[\s\S]*CopyEverything/,
  );
  await page.getByTitle("Copy stitched PNG").click();
  await expect(page.locator("body")).toHaveAttribute("data-png", /^1440x\d+$/);
  await page.getByTitle("Wrap in group").click();
  const a = await nodes.first().boundingBox();
  const a2 = await nodes.nth(1).boundingBox();
  await drag(page, page.locator(".cv-group .cv-handle"), 40, 60);
  const b = await nodes.first().boundingBox();
  const b2 = await nodes.nth(1).boundingBox();
  // Exact drop positions can be fractional. Snapping realigns the group
  // on first motion, preserving offsets between all members.
  expect(Math.abs(b!.x - a!.x - 40)).toBeLessThanOrEqual(10.5);
  expect(Math.abs(b!.y - a!.y - 60)).toBeLessThanOrEqual(10.5);
  expect(b!.x - a!.x).toBeCloseTo(b2!.x - a2!.x, 1);
  expect(b!.y - a!.y).toBeCloseTo(b2!.y - a2!.y, 1);
  await page.getByTitle("Undo", { exact: true }).click();
  expect((await nodes.first().boundingBox())!.x).toBeCloseTo(a!.x);
  await page.getByTitle("Redo", { exact: true }).click();
  expect((await nodes.first().boundingBox())!.x).toBeCloseTo(b!.x);
  await page.getByTitle("Fit to content").click();
  await expect(page.locator(".cv-group")).toBeInViewport();
});

test("switching boards flushes edits, keeps notes and isolates undo history", async ({
  page,
}) => {
  const note = page.getByLabel("Note text");
  await page.getByTitle("New note", { exact: true }).click();
  await note.fill("A note due to be saved");
  await page.getByTitle("New board", { exact: true }).click();
  await page.getByRole("textbox", { name: "New board" }).fill("Check board");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.locator(".cv-node")).toHaveCount(0);
  await expect(page.getByTitle("Undo", { exact: true })).toBeDisabled();
  const select = page.getByLabel("Switch board");
  await select.selectOption({ label: "Scratchpad" });
  await expect(note).toHaveValue("A note due to be saved");
  await select.selectOption({ label: "Check board" });
  await page.getByTitle("Rename board", { exact: true }).click();
  await page.getByRole("textbox", { name: "Rename board" }).fill("Renamed");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(select.locator("option:checked")).toHaveText("Renamed");
  await page.getByTitle("Delete board", { exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete board" })
    .click();
  await expect(note).toHaveValue("A note due to be saved");
  await page.getByTitle("Collapse history").click();
  await expect(page.locator(".cv-dock")).toHaveCount(0);
  await page.getByTitle("Show history").click();
  await expect(page.locator(".cv-dock")).toBeVisible();
  await open(page);
  await expect(note).toHaveValue("A note due to be saved");
});

test("export local image and note as PNG, then remove selection and undo", async ({
  page,
}) => {
  await page.getByLabel("Find a clip").fill("Screenshot");
  await page.locator(".cv-tile").first().click();
  await expect(page.locator(".sc-image img")).toBeVisible();
  await page.getByTitle("New note", { exact: true }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByTitle("Tidy into grid").click();
  const image = page.locator(".cv-clip");
  await expect(image).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByTitle("Download stitched PNG").click();
  expect((await downloaded).suggestedFilename()).toMatch(
    /^CopyEverything-\d+\.png$/,
  );
  await page.keyboard.press("Delete");
  await expect(page.locator(".cv-node")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator(".cv-node")).toHaveCount(2);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(page.locator(".cv-node")).toHaveCount(0);
});

test("pan, zoom and resize with a temporary Shift snap override", async ({
  page,
}) => {
  const stage = page.locator(".cv-stage");
  const note = page.locator(".cv-note");
  await stage.dblclick({ position: { x: 180, y: 200 } });
  await expect(note).toBeVisible();
  const a = await note.boundingBox();
  await page.keyboard.down("Shift");
  await drag(page, note.locator(".cv-resize"), 33, 27);
  await page.keyboard.up("Shift");
  const b = await note.boundingBox();
  expect(b!.width - a!.width).toBeCloseTo(33, 0);
  expect(b!.height - a!.height).toBeCloseTo(27, 0);
  await page.keyboard.down("Space");
  await drag(page, stage, 50, 20);
  await page.keyboard.up("Space");
  const c = await note.boundingBox();
  expect(c!.x - b!.x).toBeCloseTo(50);
  expect(c!.y - b!.y).toBeCloseTo(20);
  await page.mouse.move(c!.x, c!.y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -45);
  await page.keyboard.up("Control");
  await expect(page.getByTitle("Reset zoom")).not.toHaveText("100%");
  const d = await note.boundingBox();
  expect(d!.x).toBeCloseTo(c!.x, 0);
  expect(d!.width).toBeGreaterThan(c!.width);
});

test("send a clip from Quick Bar, compare two cards and restore the board across Tab", async ({
  page,
}) => {
  await page.keyboard.press("Tab");
  await page.getByTitle("Add to canvas", { exact: true }).click();
  const clips = page.locator(".cv-clip");
  await expect(clips).toHaveCount(1);
  await page.locator(".cv-tile").nth(1).click();
  await expect(clips).toHaveCount(2);
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByTitle("Compare selected", { exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(page.locator("#clip-query")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(clips).toHaveCount(2);
});
