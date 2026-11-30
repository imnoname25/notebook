import { expect, test, type Locator, type Page } from "@playwright/test";
import { z } from "zod";
import { setTestTheme } from "./theme-fixture";

const entity = z.object({ id: z.string(), title: z.string() });
const address = "https://example.test/path?value=1#anchor";

async function fixture(page: Page) {
  const suffix = Date.now();
  expect((await page.request.post("/api/auth/login", {
    data: { email: "admin@example.test", password: "correct horse battery staple" },
  })).ok()).toBe(true);
  const notebook = z.object({ notebook: entity }).parse(await page.request.post("/api/notebooks", {
    data: { title: `UX notebook ${suffix}` },
  }).then(response => response.json())).notebook;
  const section = z.object({ section: entity }).parse(await page.request.post("/api/sections", {
    data: { notebookId: notebook.id, title: `UX section ${suffix}` },
  }).then(response => response.json())).section;
  const note = z.object({ page: entity.extend({ revision: z.number() }) }).parse(await page.request.post("/api/pages", {
    data: { sectionId: section.id, title: `UX page ${suffix}` },
  }).then(response => response.json())).page;
  await setTestTheme(page, "studio-graphite");
  return { notebook, section, note };
}

test("Ctrl+C copies the visible link text and Ctrl+V preserves the styled link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { note } = await fixture(page);
  expect((await page.request.patch(`/api/pages/${note.id}`, {
    data: {
      expectedRevision: note.revision,
      content: [
        { id: "copy-link", type: "paragraph", content: [{ type: "link", href: address, content: [{ type: "text", text: "Named link", styles: { bold: true } }] }] },
        { id: "copy-plain", type: "paragraph", content: "Ordinary text" },
      ],
    },
  })).ok()).toBe(true);
  await page.goto(`/pages/${note.id}`);
  const link = page.locator(`.bn-editor a[href="${address}"]`);
  await expect(link).toHaveText("Named link");
  const plain = page.locator('[data-id="copy-plain"] .bn-inline-content');
  await plain.click();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("End");
  await page.keyboard.press("Shift+Home");
  const toolbar = page.locator(".bn-formatting-toolbar");
  await expect(toolbar).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("Named link");
  await page.keyboard.press("ControlOrMeta+c");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("Named link");

  const copied = await link.evaluate(element => {
    const data = new DataTransfer();
    element.dispatchEvent(new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData: data }));
    return { plain: data.getData("text/plain"), html: data.getData("text/html"), internal: data.getData("blocknote/html") };
  });
  expect(copied.plain).toBe("Named link");
  expect(copied.html).toContain("Named link");
  expect(copied.html).toContain(address);
  expect(copied.internal).toContain(address);

  const input = page.getByRole("textbox", { name: "Название страницы", exact: true });
  await input.click();
  await expect(input).toBeFocused();
  await expect(toolbar).toBeHidden();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(input).toHaveValue("Named link");
  await expect(toolbar).toBeHidden();

  const plainBox = await plain.boundingBox();
  expect(plainBox).not.toBeNull();
  await plain.click({ position: { x: plainBox!.width - 2, y: plainBox!.height / 2 } });
  await expect.poll(() => plain.evaluate(element => {
    const selection = window.getSelection();
    return selection?.isCollapsed && selection.focusNode === element.lastChild &&
      selection.focusOffset === element.textContent?.length;
  })).toBe(true);
  await page.keyboard.press("Enter");
  await expect(plain).toHaveText("Ordinary text");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(link).toHaveCount(2);
  await expect(link.last()).toHaveText("Named link");
  await expect(link.and(page.locator("strong a, a:has(strong)"))).toHaveCount(2);
  await plain.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Shift+Home");
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("Ordinary text");
  await page.keyboard.press("ControlOrMeta+c");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("Ordinary text");
});

test("desktop rows retain buttons, right click, keyboard actions, and focus return", async ({ page }) => {
  const { section, note } = await fixture(page);
  await page.goto(`/pages/${note.id}`);
  const sectionRow = page.locator('[data-nav-row="section"]').getByTitle(section.title, { exact: true });
  const pageRow = page.locator(`[data-page-select][title="${note.title}"]`);
  await expect(page.getByRole("button", { name: `Действия страницы ${note.title}` })).toBeVisible();
  await expect(page.getByRole("button", { name: `Действия раздела ${section.title}` })).toBeVisible();
  await sectionRow.click({ button: "right" });
  await expect(page.getByRole("dialog", { name: section.title })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sectionRow).toBeFocused();
  await pageRow.press("Shift+F10");
  await expect(page.getByRole("dialog", { name: note.title })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pageRow).toBeFocused();
  await pageRow.click({ button: "right" });
  await expect(page.getByRole("dialog", { name: note.title })).toBeVisible();
  await page.mouse.click(1, 1);
  await expect(page.getByRole("dialog", { name: note.title })).toBeHidden();
});

test.describe("touch row actions", () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const width of [360, 768]) {
    test(`Android shell at ${width}px supports hold, tap and a gesture-free action path`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.addInitScript(() => Object.defineProperty(window, "Capacitor", { value: { isNativePlatform: () => true } }));
      const { section, note } = await fixture(page);
      const another = z.object({ page: entity }).parse(await page.request.post("/api/pages", {
        data: { sectionId: section.id, title: "Another page" },
      }).then(response => response.json())).page;
      await page.goto(`/pages/${note.id}`);
      await expect(page.getByRole("textbox", { name: "Название страницы", exact: true })).toHaveValue(note.title);
      await page.getByRole("button", { name: "Открыть навигацию", exact: true }).tap();
      const navigation = page.getByRole("dialog", { name: "Навигация", exact: true });
      const sectionRow = navigation.getByTitle(section.title, { exact: true });
      await expect(sectionRow).toBeVisible();
      await expect(navigation.getByRole("button", { name: `Действия раздела ${section.title}` })).toHaveCount(0);

      const cdp = await context.newCDPSession(page);
      async function touch(type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) {
        await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      }
      async function hold(row: Locator, name: string) {
        await row.scrollIntoViewIfNeeded();
        const box = (await row.boundingBox())!;
        await touch("touchStart", box.x + box.width / 2, box.y + box.height / 2);
        const dialog = page.getByRole("dialog", { name, exact: true });
        try { await expect(dialog).toBeVisible(); }
        finally { await touch("touchEnd"); }
        await expect(dialog).toBeVisible();
        return dialog;
      }
      const sectionActions = await hold(sectionRow, section.title);
      await expect(sectionActions.getByRole("button", { name: "Добавить вложенный раздел" })).toBeVisible();
      await page.keyboard.press("Escape");
      await navigation.getByRole("button", { name: "Действия разделов", exact: true }).tap();
      await sectionRow.tap();
      await page.keyboard.press("Escape");
      await sectionRow.tap();

      const list = page.locator(".notebook-document-list");
      const row = list.locator("[data-page-select]").filter({ hasText: note.title });
      await expect(row).toBeVisible();
      await expect(page.getByRole("button", { name: `Избранное: ${note.title}` })).toHaveCount(0);
      await list.evaluate(element => { element.style.maxHeight = "76px"; });
      const scrollBox = (await row.boundingBox())!;
      await touch("touchStart", scrollBox.x + 32, scrollBox.y + scrollBox.height - 5);
      await touch("touchMove", scrollBox.x + 32, scrollBox.y + 5);
      await page.waitForTimeout(600);
      await touch("touchEnd");
      await expect.poll(() => list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      await expect(page.getByRole("dialog", { name: note.title })).toHaveCount(0);
      await list.evaluate(element => { element.style.removeProperty("max-height"); element.scrollTop = 0; });

      const box = (await row.boundingBox())!;
      const handle = list.locator(`[data-page-title="${another.title}"] [data-row-drag-handle]`);
      const grip = (await handle.boundingBox())!;
      await touch("touchStart", grip.x + grip.width / 2, grip.y + grip.height / 2);
      await expect(list.locator(`[data-page-title="${another.title}"] [data-page-select]`)).toHaveAttribute("aria-pressed", "true");
      await touch("touchMove", grip.x + grip.width / 2, box.y + box.height / 2);
      await touch("touchEnd");
      await expect(list.locator("[data-page-select]").first()).toContainText(another.title);
      await expect(page.getByRole("dialog", { name: another.title })).toHaveCount(0);

      const actions = await hold(row, note.title);
      await expect(actions.getByRole("button", { name: "Переместить", exact: true })).toBeVisible();
      for (const removed of ["Открыть справа", "Переместить выше", "Переместить ниже", "Отмена"]) {
        await expect(actions.getByText(removed, { exact: true })).toHaveCount(0);
      }
      await actions.getByRole("button", { name: "Добавить в избранное", exact: true }).tap();
      await expect(list.locator(`[data-page-title="${note.title}"] .notebook-favorite-indicator`)).toBeVisible();
      await page.getByRole("button", { name: "Действия страниц", exact: true }).tap();
      await row.tap();
      await page.keyboard.press("Escape");
      await row.tap();
      await expect(page.getByRole("textbox", { name: "Название страницы", exact: true })).toHaveValue(note.title);
    });
  }

  test("ordinary mobile browser keeps the inline actions even with the Android query flag", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const { section, note } = await fixture(page);
    await page.goto(`/pages/${note.id}?client=android`);
    await expect(page.getByRole("textbox", { name: "Название страницы", exact: true })).toHaveValue(note.title);
    await page.getByRole("button", { name: "Открыть навигацию", exact: true }).tap();
    const navigation = page.getByRole("dialog", { name: "Навигация", exact: true });
    await expect(navigation.getByRole("button", { name: `Действия раздела ${section.title}` })).toBeVisible();
    await navigation.getByTitle(section.title, { exact: true }).tap();
    await expect(page.getByRole("button", { name: `Действия страницы ${note.title}` })).toBeVisible();
    await expect(page.getByRole("button", { name: "Действия страниц", exact: true })).toHaveCount(0);
  });
});

test("page link copies the absolute URL with Clipboard API or the dialog-safe fallback", async ({ page, context, baseURL }) => {
  if (baseURL && new URL(baseURL).protocol === "https:") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { note } = await fixture(page);
  const action = () => page.getByRole("button", { name: `Действия страницы ${note.title}`, exact: true });
  const expected = new URL(`/pages/${note.id}`, baseURL).href;
  await page.goto(`/pages/${note.id}`);
  const secure = await page.evaluate(() => window.isSecureContext);
  const origin = new URL(expected);
  expect(secure).toBe(origin.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname));
  if (secure) {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await action().click();
    await page.getByRole("button", { name: "Копировать ссылку", exact: true }).click();
    await expect(page.getByText("Ссылка скопирована", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
  }
  await page.reload();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    document.addEventListener("copy", () => {
      const field = document.activeElement;
      if (field instanceof HTMLTextAreaElement) {
        document.body.dataset.copiedPageUrl = field.value.slice(field.selectionStart, field.selectionEnd);
        document.body.dataset.copyInsideDialog = String(Boolean(field.closest('[role="dialog"]')));
      }
    });
  });
  await action().click();
  await page.getByRole("button", { name: "Копировать ссылку", exact: true }).click();
  await expect(page.getByText("Ссылка скопирована", { exact: false })).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-copied-page-url", expected);
  await expect(page.locator("body")).toHaveAttribute("data-copy-inside-dialog", "true");
  await page.evaluate(() => { document.execCommand = () => false; });
  await action().click();
  await page.getByRole("button", { name: "Копировать ссылку", exact: true }).click();
  await expect(page.getByText("Не удалось скопировать ссылку", { exact: false })).toBeVisible();
  await expect(page.getByText("Ссылка скопирована", { exact: false })).toHaveCount(0);
});

test("print opens the selected note and the PDF includes formatted content without app controls", async ({ page }, info) => {
  const { section, note } = await fixture(page);
  const other = z.object({ page: entity }).parse(await page.request.post("/api/pages", {
    data: { sectionId: section.id, title: "Unprinted note" },
  }).then(response => response.json())).page;
  expect((await page.request.patch(`/api/pages/${note.id}`, {
    data: { expectedRevision: note.revision, content: [
      { id: "print-bold", type: "paragraph", content: [{ type: "text", text: "Bold print text", styles: { bold: true } }] },
      { id: "print-table", type: "table", content: { type: "tableContent", rows: [{ cells: [[{ type: "text", text: "Printed table cell", styles: {} }]] }] } },
      { id: "print-image", type: "image", props: { url: "/icons/icon-192.png", previewWidth: 100 } },
    ] },
  })).ok()).toBe(true);
  await page.addInitScript(() => {
    window.print = () => {
      document.body.dataset.printedPage = document.querySelector<HTMLElement>("[data-print-selected]")?.dataset.pageId;

    };
  });
  await page.goto(`/pages/${other.id}`);
  await page.getByRole("button", { name: `Действия страницы ${note.title}`, exact: true }).click();
  await page.getByRole("button", { name: "Экспорт → Печать / PDF", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Печать / PDF", exact: true });
  await dialog.getByRole("button", { name: "Печать", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed-page", note.id);
  await expect(dialog).toBeHidden();
  await page.emulateMedia({ media: "print" });
  const printed = page.locator(".notebook-print-document");
  await expect(printed.locator(".notebook-print-title")).toHaveText(note.title);
  await expect(printed.locator(".notebook-print-title")).toBeVisible();
  await expect(printed.locator(".bn-editor strong")).toHaveText("Bold print text");
  await expect(printed.locator(".bn-editor table")).toContainText("Printed table cell");
  await expect(printed.locator(".bn-editor img")).toBeVisible();
  for (const selector of [".notebook-page-list", ".document-tabs", ".notebook-breadcrumbs", ".notebook-page-title-input", ".editor-formatting-host"]) {
    await expect(page.locator(selector).first()).toBeHidden();
  }
  const pdf = await page.pdf({ path: info.outputPath("notebook-print.pdf"), preferCSSPageSize: true });
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(printed).toHaveCount(0);
});
