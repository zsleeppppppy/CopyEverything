import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function history(page: Page) {
  // Exercise pre-upgrade file rows with a browser-only in-memory image provider.
  // The real filesystem reader is covered separately in the native tests.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(text: string) {
          document.body.dataset.text = text;
        },
        async write(items: ClipboardItem[]) {
          const image = await createImageBitmap(
            await items[0].getType("image/png"),
          );
          document.body.dataset.size = image.width + "x" + image.height;
          image.close();
        },
      },
    });
  });
  await page.goto("/");
  await expect(page.locator(".sc-swatch")).toBeVisible();
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem("clipbench_mock_v1")!);
    const base = {
      ...db.items[0],
      isPinned: false,
      detectedType: "plain",
      sourceApp: "Finder",
      kind: "file",
    };
    const image = (width: number, height: number, color: string) => {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, width, height);
      return c.toDataURL();
    };
    const files = [
      "/directory/a.pdf",
      "/directory/方案 1.PNG",
      "/directory/方案 2.jpg",
    ];
    db.items = [
      {
        ...base,
        id: "files",
        textContent: files.join("\n"),
        previewMeta: {
          files,
          mockImages: [image(610, 320, "blue"), image(420, 270, "red")],
        },
      },
      {
        ...base,
        id: "missing",
        textContent: "/directory/old.png",
        previewMeta: { files: ["/directory/old.png"] },
      },
      {
        ...base,
        id: "ordinary",
        textContent: "/directory/readme.md",
        previewMeta: { files: ["/directory/readme.md"] },
      },
      {
        ...base,
        id: "web-text",
        kind: "html",
        sourceApp: "Safari",
        textContent: "This is a paragraph",
        previewMeta: { html: "<p>This is a paragraph</p>" },
      },
      {
        ...base,
        id: "string",
        kind: "text",
        sourceApp: "Terminal",
        textContent: "/directory/not-a-file.png",
        previewMeta: {},
      },
      {
        ...base,
        id: "code",
        kind: "html",
        sourceApp: "Safari",
        textContent: "const i = 1;",
        detectedType: "code",
        previewMeta: { html: "<b>const i = 1;</b>" },
      },
      {
        ...base,
        id: "json",
        kind: "text",
        sourceApp: "VS Code",
        textContent: '{"ready":true}',
        detectedType: "json",
        previewMeta: {},
      },
      {
        ...base,
        id: "screen",
        kind: "image",
        sourceApp: "Screenshot",
        textContent: "Image · 200 × 110",
        blobPath: image(200, 110, "green"),
        previewMeta: {},
      },
    ];
    localStorage.setItem("clipbench_mock_v1", JSON.stringify(db));
  });
  await page.reload();
  await expect(page.locator(".q-row")).toHaveCount(8);
}

test("inclusive filters find web text, JSON, pixels and file references, with a clear reset", async ({
  page,
}) => {
  await history(page);
  const rows = page.locator(".q-row");
  await button(page, "Text").click();
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("This is a paragraph");
  await expect(rows.nth(1)).toContainText("not-a-file.png");
  await button(page, "Code").click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText("ready");
  await button(page, "Images").click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toContainText("Image · 200");
  await page.getByLabel("Source app").selectOption("Finder");
  await expect(rows).toHaveCount(2);
  await button(page, "Text").click();
  await expect(page.locator(".q-stream .q-empty")).toContainText("All sources");
  await button(page, "Reset filters").click();
  await expect(rows).toHaveCount(8);
  await page.getByLabel("Other types").selectOption("Files");
  await expect(rows).toHaveCount(3);
  await expect(rows.last()).toContainText("readme.md");
});

test("local previews support thumbnails, multiple files, pixel copy, selected editor, missing files and canvas", async ({
  page,
}) => {
  await history(page);
  await button(page, "Images").click();
  await expect(
    page.locator(".q-row").first().locator(".q-icon img"),
  ).toBeVisible();
  await expect(page.locator(".sc-file-image img")).toHaveAttribute(
    "alt",
    "方案 1.PNG",
  );
  await expect(page.locator(".sc-file-paths")).toContainText("a.pdf");
  await button(page, "Next image").click();
  await expect(page.locator(".sc-file-image img")).toHaveJSProperty(
    "naturalWidth",
    420,
  );
  await button(page, "Copy image").click();
  await expect(page.locator("body")).toHaveAttribute("data-size", "420x270");
  await button(page, "Edit image").click();
  await expect(page.getByRole("dialog")).toContainText("420 × 270");
  await page.keyboard.press("Escape");
  await page.getByTitle("Copy the original file selection").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-text",
    /a.pdf.*方案 1.PNG.*方案 2.jpg/s,
  );
  await page.locator(".q-row").nth(1).click();
  await expect(page.locator(".sc-missing")).toContainText(
    "Image file unavailable",
  );
  await expect(page.locator(".sc-file-paths")).toContainText("old.png");
  await page.locator(".q-row").first().click();
  await page.getByTitle("Add to canvas").click();
  await expect(page.locator(".cv-node .sc-file-image img")).toHaveAttribute(
    "alt",
    "方案 1.PNG",
  );
});

test("Mac screenshot preference is read on opening, only saved on explicit change, and never changes in a browser", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".sc-swatch")).toBeVisible();
  const open = () => page.keyboard.press("Control+,");
  const toggle = page.getByRole("checkbox", { name: /Save Mac screenshots/ });
  await open();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(toggle).toHaveCount(0);
  await button(page, "Cancel").click();
  // Reproduce the macOS preference over the same bridge used by the dialog.
  // No live screenshot settings or clipboard data are touched.
  await page.evaluate(async () => {
    const modulePath = "/src/lib/bridge.ts";
    const { clipBridge } = await import(modulePath);
    let destination = false;
    clipBridge.screenshotTarget = async () => destination;
    const save = clipBridge.saveSettings.bind(clipBridge);
    clipBridge.saveSettings = async (settings: unknown, change?: boolean) => {
      if (change !== undefined) {
        destination = change;
        document.body.dataset.writes =
          (document.body.dataset.writes ?? "") + Number(change);
      }
      await save(settings);
    };
  });
  await open();
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await button(page, "Cancel").click();
  await open();
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await toggle.uncheck();
  await button(page, "Save changes").click();
  await expect(page.locator("body")).not.toHaveAttribute("data-writes", /.*/);
  await open();
  await toggle.check();
  await button(page, "Save changes").click();
  await expect(page.locator("body")).toHaveAttribute("data-writes", "1");
  await open();
  await expect(toggle).toBeChecked();
  await button(page, "简体中文").click();
  await page
    .getByRole("checkbox", { name: /Mac 截图直接存到剪贴板/ })
    .uncheck();
  await button(page, "保存更改").click();
  await expect(page.locator("body")).toHaveAttribute("data-writes", "10");
});
