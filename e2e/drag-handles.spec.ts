import { setTestTheme } from "./theme-fixture";
import { tableAction } from "./table-controls";
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import { z } from "zod";
const entity = z.object({ id: z.string() });
const noteSchema = entity.extend({ title: z.string(), revision: z.number(), content: z.array(z.record(z.string(), z.unknown())) });
const text = (text: string) => [{ type: "text", text, styles: {} }];
async function setup(page: Page) {
  const credentials = { email: "admin@example.test", password: "correct horse battery staple" };
  const { needsSetup } = z.object({ needsSetup: z.boolean() }).parse(await page.request.get("/api/auth/status").then(r => r.json()));
  expect((await page.request.post(needsSetup ? "/api/auth/setup" : "/api/auth/login", { data: needsSetup ? { ...credentials, name: "Drag handles" } : credentials })).ok()).toBe(true);
  const { notebook } = z.object({ notebook: entity }).parse(await page.request.post("/api/notebooks", { data: { title: "Minimal drag" } }).then(r => r.json()));
  const { section } = z.object({ section: entity }).parse(await page.request.post("/api/sections", { data: { notebookId: notebook.id, title: "Drag documents" } }).then(r => r.json()));
  const get = async (id: string) => z.object({ page: noteSchema }).parse(await page.request.get(`/api/pages/${id}`).then(r => r.json())).page;
  const create = async (title: string, content: unknown[] = []) => {
    const { page: note } = z.object({ page: noteSchema }).parse(await page.request.post("/api/pages", { data: { sectionId: section.id, title } }).then(r => r.json()));
    if (content.length) expect((await page.request.patch(`/api/pages/${note.id}`, { data: { expectedRevision: note.revision, content } })).ok()).toBe(true);return get(note.id);
  };return { create, get, section };
}
async function readyDocument(page: Page, pageId: string, navigate: () => Promise<unknown>) {
  // A cold reload first loads preferences/tree, then requests the document.
  // Start the editor readiness assertion after that specific read succeeds.
  const loaded = page.waitForResponse(response => new URL(response.url()).pathname === `/api/pages/${pageId}` && response.request().method() === "GET" && response.status() === 200);
  await navigate();await loaded;
  await expect(page.locator(`[data-page-id="${pageId}"] .bn-editor`)).toHaveAttribute("contenteditable", "true");
}
function blockMenuHost(editor: ReturnType<Page["locator"]>) {
  return editor.locator("..");
}
async function blockMenu(page: Page, id: string, scope = page.locator(".notebook-editor").first()) {
  await expect(scope.locator(".bn-editor")).toHaveAttribute("contenteditable", "true");await scope.locator(`[data-id="${id}"]`).first().hover();const handle = blockMenuHost(scope).getByRole("button", { name: "Действия с блоком", exact: true });await expect(handle).toHaveAttribute("data-block-id", id);await handle.click();
}
async function dragBlock(page: Page, id: string, destination: string, scope: ReturnType<Page["locator"]>, edge: "before" | "after" = "after") {
  await scope.locator(`[data-id="${id}"]`).first().hover();const handle = blockMenuHost(scope).locator(".notebook-block-handle");await expect(handle).toHaveAttribute("data-block-id", id);const source = (await handle.boundingBox())!, target = (await scope.locator(`[data-id="${destination}"]`).first().boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);await page.mouse.down();const y = edge === "before" ? target.y + 1 : target.y + target.height - 1;await page.mouse.move(target.x + 70, y, { steps: 15 });await page.mouse.move(target.x + 72, y);
  await expect(page.locator(".bn-drag-preview")).toHaveCount(1);await expect(page.locator(".prosemirror-dropcursor-block, .prosemirror-dropcursor-inline").first()).toBeVisible();await page.mouse.up();
}

for (const failFirst of [false, true]) test(`page order persists rapid intents when the first write ${failFirst ? "fails" : "is delayed"}`, async ({ page }) => {
  const { create, section } = await setup(page);
  const a = await create("Порядок А"), b = await create("Порядок Б"), c = await create("Порядок В");
  await page.goto(`/pages/${a.id}`);
  const list = page.locator(".notebook-page-list");
  const order = () => list.locator("[data-page-title]").evaluateAll(rows => rows.map(row => row.getAttribute("data-page-title")));
  const move = async (title: string, direction: "выше" | "ниже") => {
    const row = list.locator("[data-page-select]").filter({ has: page.getByText(title, { exact: true }) });
    await row.focus();
    await page.keyboard.press("Space");
    await expect(row).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press(direction === "выше" ? "ArrowUp" : "ArrowDown");
    await expect(list.locator('[data-drop-target="true"]')).toHaveCount(1);
    await page.keyboard.press("Space");
  };
  const first = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  const requests: string[][] = [];
  const completed: number[] = [];
  await page.route("**/api/reorder/pages", async route => {
    const { ids } = z.object({ ids: z.array(z.string()) }).parse(route.request().postDataJSON());
    const number = requests.push(ids);
    if (number === 1) {
      first.resolve();
      await release.promise;
    }
    if (number === 1 && failFirst) await route.fulfill({ status: 500, json: { error: "Ошибка тестовой перестановки" } });
    else await route.fulfill({ response: await route.fetch() });
    completed.push(number);
  });
  try {
    await expect.poll(order).toEqual([a.title, b.title, c.title]);
    await move(b.title, "ниже");
    await first.promise;
    await expect.poll(order).toEqual([a.title, c.title, b.title]);
    await move(b.title, "выше");
    await expect.poll(order).toEqual([a.title, b.title, c.title]);
    await move(b.title, "выше");
    await expect.poll(order).toEqual([b.title, a.title, c.title]);
    expect(requests).toEqual([[a.id, c.id, b.id]]);
  } finally {
    release.resolve();
  }
  await expect.poll(() => completed).toEqual([1, 2, 3]);
  expect(requests).toEqual([[a.id, c.id, b.id], [a.id, b.id, c.id], [b.id, a.id, c.id]]);

  const db = new Client({ connectionString: process.env.E2E_DATABASE_URL });
  await db.connect();
  try {
    const { rows } = await db.query<{ id: string }>(
      'SELECT id FROM "Page" WHERE "sectionId" = $1 AND "deletedAt" IS NULL ORDER BY "sortOrder"', [section.id],
    );
    expect(rows.map(row => row.id)).toEqual([b.id, a.id, c.id]);
  } finally {
    await db.end();
  }
  await page.reload();
  await expect.poll(order).toEqual([b.title, a.title, c.title]);
  await page.goto("/");
  await page.goto(`/pages/${a.id}`);
  await expect.poll(order).toEqual([b.title, a.title, c.title]);
});

for (const theme of ["studio-graphite", "studio-atelier"]) {
  test(`${theme}: page rows drag without handles, accidental navigation or action conflicts`, async ({ page, browser }, info) => {
    test.setTimeout(120_000);const { create, section } = await setup(page);const a = await create("Открытая страница"), b = await create("Перетаскиваемая страница"), c = await create("Последняя страница");
    await setTestTheme(page, theme);await page.setViewportSize({ width: 1440, height: 900 });await page.goto(`/pages/${a.id}`);
    const list = page.locator(".notebook-page-list"), row = (title: string) => list.locator(`[data-page-title="${title}"]`), select = (title: string) => row(title).locator("[data-page-select]");
    await expect(list.getByRole("button", { name: /^Перетащить страницу/ })).toHaveCount(0);await expect(list.locator(".lucide-grip-vertical")).toHaveCount(0);
    await select(b.title).click();await expect(page).toHaveURL(new RegExp(`/pages/${b.id}`));await select(a.title).click();await expect(page).toHaveURL(new RegExp(`/pages/${a.id}`));
    await select(b.title).focus();await page.keyboard.press("Enter");await expect(page).toHaveURL(new RegExp(`/pages/${b.id}`));await select(a.title).click();await expect(page).toHaveURL(new RegExp(`/pages/${a.id}`));
    const orders: string[] = [];page.on("request", request => { if (new URL(request.url()).pathname === "/api/reorder/pages") orders.push(request.postData() ?? ""); });
    await row(b.title).getByRole("button", { name: `Избранное: ${b.title}`, exact: true }).click();await expect(row(b.title).getByRole("button", { name: `Избранное: ${b.title}`, exact: true })).toHaveAttribute("aria-pressed", "true");expect(orders).toHaveLength(0);
    const source = (await select(b.title).boundingBox())!, destination = (await select(c.title).boundingBox())!;
    await page.mouse.move(source.x + 70, source.y + source.height / 2);await page.mouse.down();await page.mouse.move(source.x + 72, source.y + source.height / 2 + 2);expect(orders).toHaveLength(0);await page.mouse.move(destination.x + 70, destination.y + destination.height - 4, { steps: 12 });
    await expect(select(b.title)).toHaveAttribute("aria-pressed", "true");await page.mouse.up();await expect.poll(() => orders.length).toBe(1);await expect(page).toHaveURL(new RegExp(`/pages/${a.id}`));
    const titles = () => list.locator("[data-page-title]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-page-title")));await expect.poll(titles).toEqual([a.title, c.title, b.title]);
    const savedOrder = page.waitForResponse(response => new URL(response.url()).pathname === "/api/reorder/pages" && response.request().postDataJSON()?.ids?.[1] === b.id);
    await select(b.title).focus();await page.keyboard.press("Space");await expect(select(b.title)).toHaveAttribute("aria-pressed", "true");await page.keyboard.press("ArrowUp");await expect(row(c.title)).toHaveAttribute("data-drop-target", "true");await page.keyboard.press("Space");await expect.poll(titles).toEqual([a.title, b.title, c.title]);await expect(page).toHaveURL(new RegExp(`/pages/${a.id}`));
    await expect.poll(() => orders.length).toBe(2);await row(b.title).getByRole("button", { name: `Действия страницы ${b.title}`, exact: true }).click();expect(orders).toHaveLength(2);await page.keyboard.press("Escape");
    expect((await savedOrder).ok()).toBe(true);await page.reload();await expect.poll(titles).toEqual([a.title, b.title, c.title]);await page.screenshot({ path: info.outputPath(`${theme}-page-rows.png`), animations: "disabled" });
    const result = await page.request.get(`/api/pages?sectionId=${section.id}`);expect(result.ok()).toBe(true);
    for (let i = 0; i < 12; i++) await create(`Scroll fixture ${i}`);
    for (const width of [360, 840]) {
      const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width, height: 900 }, hasTouch: true, isMobile: true });await context.addCookies(await page.context().cookies());const touch = await context.newPage();await setTestTheme(touch, theme);
      try {
        await readyDocument(touch, a.id, () => touch.goto(`/pages/${a.id}`));if (width === 360) await touch.getByRole("button", { name: "Страницы", exact: true }).tap();const touchList = touch.locator(".notebook-page-list");await touch.screenshot({ path: info.outputPath(`${theme}-page-touch-${width}.png`), animations: "disabled" });const before = touch.url();const reorder: string[] = [];touch.on("request", request => { if (new URL(request.url()).pathname === "/api/reorder/pages") reorder.push(request.postData() ?? ""); });
        await expect(touchList.locator(`[data-page-title="${b.title}"] [data-page-select]`)).toBeVisible();const session = await context.newCDPSession(touch);let source = (await touchList.locator(`[data-page-title="${b.title}"] [data-page-select]`).boundingBox())!;
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: source.x + 40, y: source.y + 30, id: 1 }] });await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: source.x + 40, y: source.y - 55, id: 1 }] });await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });expect(reorder).toHaveLength(0);
        await readyDocument(touch, a.id, () => touch.reload());if (width === 360) await touch.getByRole("button", { name: "Страницы", exact: true }).tap();await expect(touchList.locator(`[data-page-title="${b.title}"] [data-page-select]`)).toBeVisible();const moving = width === 360 ? b : c, destination = width === 360 ? c : b;source = (await touchList.locator(`[data-page-title="${moving.title}"] [data-page-select]`).boundingBox())!;const target = (await touchList.locator(`[data-page-title="${destination.title}"] [data-page-select]`).boundingBox())!;
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: source.x + 40, y: source.y + source.height / 2, id: 2 }] });await touch.waitForTimeout(350); // Intentional long-press gesture, not an application readiness wait.
        await expect(touchList.locator(`[data-page-title="${moving.title}"] [data-page-select]`)).toHaveAttribute("aria-pressed", "true");await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: target.x + 40, y: target.y + target.height / 2, id: 2 }] });await expect(touchList.locator(`[data-page-title="${destination.title}"]`)).toHaveAttribute("data-drop-target", "true");await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });await expect.poll(() => reorder.length).toBe(1);expect(touch.url()).toBe(before);await session.detach();
      } finally { await context.close(); }
    }

  });
  test(`${theme}: native block handle, insert, drag, text selection, template and touch menus`, async ({ page, browser }, info) => {
    test.setTimeout(240_000);await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);const { create, get } = await setup(page);const errors: string[] = [];page.on("pageerror", error => errors.push(error.message));page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    const table = { id: "drag-table", type: "table", content: { type: "tableContent", columnWidths: [180, 220, 240], rows: [{ cells: [text("Name"), text("Value"), text("Link")] }, { cells: [text("Русское длинное имя"), text("Technical"), text("https://example.test/long/path")] }] } };
    const a = await create(`BlockDrag${Date.now()}`, [{ id: "drag-one", type: "paragraph", content: text("Первый блок для выделения текста") }, { id: "drag-two", type: "paragraph", content: text("Второй блок") }, { id: "drag-three", type: "paragraph", content: text("Третий блок") }, { id: "drag-callout", type: "callout", props: { kind: "info" }, content: text("Callout"), children: [{ type: "bulletListItem", content: text("Вложенный список") }] }, { id: "drag-toggle", type: "toggleListItem", content: text("Toggle"), children: [{ type: "paragraph", content: text("Hidden child") }] }, { type: "columns", props: { count: 2 }, children: [{ type: "columnPanel", children: [table] }, { type: "columnPanel", children: [{ type: "paragraph", content: text("Соседняя колонка") }] }] }]);
    const upload = await page.request.post("/api/uploads", { multipart: { pageId: a.id, file: { name: "synthetic.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvX8AAAAASUVORK5CYII=", "base64") } } });expect(upload.ok()).toBe(true);const { url } = z.object({ url: z.string() }).parse(await upload.json());const mediaBase = await get(a.id);expect((await page.request.patch(`/api/pages/${a.id}`, { data: { expectedRevision: mediaBase.revision, content: [...mediaBase.content, { id: "drag-image", type: "image", props: { url, name: "Synthetic image", previewWidth: 80 } }, { id: "drag-file", type: "file", props: { url, name: "Synthetic file" } }] } })).ok()).toBe(true);
    await setTestTheme(page, theme);await page.setViewportSize({ width: 1920, height: 1000 });await page.goto(`/pages/${a.id}`);const editor = page.locator(".notebook-editor").first();
    await page.getByTestId("desktop-app-header").hover();await expect(blockMenuHost(editor).locator(".notebook-block-handle")).not.toBeVisible();const beforeBox = (await editor.locator('[data-id="drag-one"]').first().boundingBox())!;
    await blockMenu(page, "drag-one");await expect(blockMenuHost(editor).locator(".bn-side-menu button")).toHaveCount(1);await expect(page.locator('[data-test="dragHandleAdd"]')).toHaveCount(0);await expect(page.getByRole("menuitem", { name: "Добавить блок выше", exact: true })).toBeVisible();await page.screenshot({ path: info.outputPath(`${theme}-block-menu-1920.png`), animations: "disabled" });
    await page.getByRole("menuitem", { name: "Добавить блок выше", exact: true }).click();await expect.poll(async () => (await get(a.id)).content[0]!.id).not.toBe("drag-one");await page.keyboard.press("Control+z");await expect.poll(async () => (await get(a.id)).content[0]!.id).toBe("drag-one");await page.keyboard.press("Control+y");await expect.poll(async () => (await get(a.id)).content[0]!.id).not.toBe("drag-one");await page.keyboard.press("Control+z");
    await blockMenu(page, "drag-one");await page.getByRole("menuitem", { name: "Добавить блок ниже", exact: true }).click();await expect.poll(async () => (await get(a.id)).content[1]!.id).not.toBe("drag-two");await page.keyboard.press("Control+z");
    await blockMenu(page, "drag-one");await page.getByRole("menuitem", { name: "Дублировать", exact: true }).click();await expect.poll(async () => (await get(a.id)).content.filter(block => JSON.stringify(block.content ?? []).includes("Первый блок")).length).toBe(2);const duplicate = (await get(a.id)).content.find(block => block.id !== "drag-one" && JSON.stringify(block.content ?? []).includes("Первый блок"))!;await blockMenu(page, String(duplicate.id));await page.getByRole("menuitem", { name: "Удалить", exact: true }).click();await expect.poll(async () => (await get(a.id)).content.filter(block => JSON.stringify(block.content ?? []).includes("Первый блок")).length).toBe(1);
    await blockMenu(page, "drag-one");await page.getByRole("menuitem", { name: "Копировать как текст", exact: true }).click();await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("Первый блок");
    const inline = editor.locator('[data-id="drag-one"] .bn-inline-content');await inline.click();const box = (await inline.boundingBox())!;await page.mouse.move(box.x + 2, box.y + 8);await page.mouse.down();await page.mouse.move(box.x + 150, box.y + 8, { steps: 10 });await page.mouse.up();expect(await page.evaluate(() => window.getSelection()?.toString().length ?? 0)).toBeGreaterThan(3);expect((await get(a.id)).content.slice(0, 3).map(b => b.id)).toEqual(["drag-one", "drag-two", "drag-three"]);
    await inline.click();await expect(editor.locator(".bn-toolbar")).not.toBeVisible();await editor.locator('[data-id="drag-one"]').first().hover();const handle = blockMenuHost(editor).locator(".notebook-block-handle");const h = (await handle.boundingBox())!, target = (await editor.locator('[data-id="drag-three"]').first().boundingBox())!;
    await page.evaluate(() => { for (const type of ["pointerdown", "mousedown", "dragstart", "dragover", "drop"]) document.addEventListener(type, event => { const target = event.target as HTMLElement;const log = JSON.parse(document.documentElement.dataset.dragDiagnostic ?? "[]") as unknown[];log.push({ type, target: target.tagName, className: target.className, prevented: event.defaultPrevented });document.documentElement.dataset.dragDiagnostic = JSON.stringify(log.slice(-20)); }); });
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);await page.mouse.down();await page.mouse.move(target.x + 80, target.y + target.height - 2, { steps: 15 });await page.mouse.move(target.x + 82, target.y + target.height - 1);await info.attach("native-drag-events", { body: await page.evaluate(() => document.documentElement.dataset.dragDiagnostic ?? "[]"), contentType: "application/json" });await expect(page.locator(".prosemirror-dropcursor-block, .prosemirror-dropcursor-inline").first()).toBeVisible();await page.mouse.up();await expect.poll(async () => (await get(a.id)).content.slice(0, 3).map(b => b.id)).toEqual(["drag-two", "drag-three", "drag-one"]);await inline.click();await page.keyboard.press("Control+z");await expect.poll(async () => (await get(a.id)).content[0]!.id).toBe("drag-one");
    const nestedBefore = (await get(a.id)).content.find(block => block.id === "drag-callout")!.children;await dragBlock(page, "drag-callout", "drag-one", editor, "before");await expect.poll(async () => (await get(a.id)).content[0]!.id).toBe("drag-callout");expect((await get(a.id)).content[0]!.children).toEqual(nestedBefore);await inline.click();await page.keyboard.press("Control+z");await expect.poll(async () => (await get(a.id)).content[0]!.id).toBe("drag-one");
    await inline.click();await page.keyboard.press("Alt+Shift+b");await expect(page.getByRole("menuitem", { name: "Добавить блок выше", exact: true })).toBeVisible();await page.keyboard.press("Escape");await expect(editor.locator(".bn-editor")).toBeFocused();expect((await inline.boundingBox())!.x).toBe(beforeBox.x);
    await page.setViewportSize({ width: 1440, height: 900 });await blockMenu(page, "drag-callout");await page.screenshot({ path: info.outputPath(`${theme}-block-menu-1440.png`), animations: "disabled" });await page.keyboard.press("Escape");
    for (const blockId of ["drag-toggle", "drag-table", "drag-image", "drag-file"]) { await blockMenu(page, blockId);await expect(blockMenuHost(editor).locator(".notebook-block-handle")).toHaveAttribute("data-block-id", blockId);await page.keyboard.press("Escape"); }
    const buddy = await create(`DragBuddy${Date.now()}`, [{ id: "buddy-block", type: "paragraph", content: text("Independent editor") }]);await page.locator('.workspace-editor-slot[data-pane="left"]').getByRole("button", { name: "Второе рабочее пространство", exact: true }).click();await page.keyboard.press("Control+k");await page.getByRole("combobox", { name: "Быстрый поиск", exact: true }).fill(buddy.title);await page.getByRole("region", { name: "Быстрый поиск документов" }).getByRole("option").filter({ hasText: buddy.title }).click();
    const left = page.locator('.workspace-editor-slot[data-pane="left"]'), right = page.locator('.workspace-editor-slot[data-pane="right"]');const rightBefore = await get(buddy.id);await blockMenu(page, "drag-one", left.locator(".notebook-editor"));await page.getByRole("menuitem", { name: "Дублировать", exact: true }).click();await expect.poll(async () => (await get(a.id)).content.filter(b => JSON.stringify(b.content ?? []).includes("Первый блок")).length).toBe(2);expect(await get(buddy.id)).toEqual(rightBefore);await left.locator('[data-id="drag-one"] .bn-inline-content').click();await page.keyboard.press("Control+z");await expect.poll(async () => (await get(a.id)).content.filter(b => JSON.stringify(b.content ?? []).includes("Первый блок")).length).toBe(1);const leftBefore = await get(a.id);
    await blockMenu(page, "buddy-block", right.locator(".notebook-editor"));await page.getByRole("menuitem", { name: "Добавить блок ниже", exact: true }).click();await expect.poll(async () => (await get(buddy.id)).content.length).toBe(2);expect(await get(a.id)).toEqual(leftBefore);await page.screenshot({ path: info.outputPath(`${theme}-split-blocks.png`), animations: "disabled" });
    const templateResponse = await page.request.post("/api/templates", { data: { name: `DragTemplate${theme}`, icon: "file-text", content: [{ id: "template-drag", type: "paragraph", content: text("Template original") }, { id: "template-next", type: "paragraph", content: text("Template next") }] } });expect(templateResponse.ok()).toBe(true);await page.getByRole("button", { name: "Шаблоны", exact: true }).click();const manager = page.getByRole("dialog", { name: "Шаблоны", exact: true });await manager.getByRole("article").filter({ hasText: `DragTemplate${theme}` }).getByRole("button", { name: "Изменить", exact: true }).click();const dialog = page.getByRole("dialog", { name: "Изменить шаблон", exact: true });await blockMenu(page, "template-drag", dialog.locator(".notebook-editor"));await page.getByRole("menuitem", { name: "Дублировать", exact: true }).click();await expect(dialog.getByText("Есть несохранённые изменения", { exact: true })).toBeVisible();await dialog.getByRole("button", { name: "Закрыть редактор шаблона", exact: true }).click();const guard = page.getByRole("alertdialog", { name: "Несохранённые изменения шаблона", exact: true });await guard.getByRole("button", { name: "Продолжить редактирование", exact: true }).click();await dragBlock(page, "template-drag", "template-next", dialog.locator(".notebook-editor"));await expect(dialog.locator(".bn-editor > .bn-block-group > .bn-block-outer").last()).toHaveAttribute("data-id", "template-drag");await page.screenshot({ path: info.outputPath(`${theme}-template-block-menu.png`), animations: "disabled" });await dialog.getByRole("button", { name: "Закрыть редактор шаблона", exact: true }).click();await guard.getByRole("button", { name: "Отменить изменения и закрыть", exact: true }).click();await manager.getByRole("button", { name: "Закрыть", exact: true }).click();
    for (const width of [360, 840]) {
      const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width, height: 900 }, hasTouch: true, isMobile: true, permissions: ["clipboard-read", "clipboard-write"] });await context.addCookies(await page.context().cookies());const touch = await context.newPage();await setTestTheme(touch, theme);
      try {
        await touch.goto(`/pages/${a.id}`);await touch.locator('[data-id="drag-one"] .bn-inline-content').tap();const actions = touch.getByRole("button", { name: "Действия выбранного блока", exact: true });await expect(actions).toBeVisible();await expect(touch.locator(".notebook-block-handle")).not.toBeVisible();await actions.tap();await touch.getByRole("menuitem", { name: "Добавить блок ниже", exact: true }).tap();await expect(touch.getByText("Сохранено", { exact: true })).toBeVisible();
        const touchInline = touch.locator('[data-id="drag-one"] .bn-inline-content');await touchInline.tap();await touchInline.dispatchEvent("compositionstart", { data: "" });await touchInline.dispatchEvent("keydown", { key: "B", code: "KeyB", altKey: true, shiftKey: true, isComposing: true, keyCode: 229 });await expect(touch.getByRole("menuitem", { name: "Добавить блок ниже", exact: true })).toHaveCount(0);await touchInline.dispatchEvent("compositionend", { data: "" });
        await touch.locator('[data-id="drag-table"] td').first().tap();await expect(touch.locator(".notebook-table-actions")).toHaveCount(0);await tableAction(touch, "Добавить строку", true);await expect(touch.locator('[data-id="drag-table"] tr')).toHaveCount(width === 360 ? 3 : 4);expect(await touch.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);await touch.screenshot({ path: info.outputPath(`${theme}-touch-block-${width}.png`), animations: "disabled" });await expect(touch.getByText("Сохранено", { exact: true })).toBeVisible();
      } finally { await context.close(); }
    }
    expect(errors).toEqual([]);
  });
}
