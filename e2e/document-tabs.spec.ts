import { THEMES } from "../src/lib/themes";
import { setTestTheme } from "./theme-fixture";
import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import { expectRestoredDocument } from "./workspace-ready";

const credentials = { email: "admin@example.test", password: "correct horse battery staple" };
async function setup(page: Page, titles = ["First tab", "Second tab", "Third tab"]) {
  const { needsSetup } = z.object({ needsSetup: z.boolean() }).parse(await page.request.get("/api/auth/status").then(r=>r.json()));
  expect((await page.request.post(needsSetup ? "/api/auth/setup" : "/api/auth/login", { data: needsSetup ? { ...credentials, name: "Tabs test" } : credentials })).ok()).toBe(true);
  const id = z.object({ id: z.string() });
  const { notebook } = z.object({ notebook: id }).parse(await page.request.post("/api/notebooks", { data: { title: "Tabs E2E" } }).then(r=>r.json()));
  const { section } = z.object({ section: id }).parse(await page.request.post("/api/sections", { data: { title: "Tabs", notebookId: notebook.id } }).then(r=>r.json()));
  const notes = [];
  for (const title of titles) {
    const result = await page.request.post("/api/pages", { data: { title, sectionId: section.id } });
    expect(result.ok()).toBe(true);notes.push({ ...z.object({ page: id.extend({ title: z.string(), sectionId: z.string() }) }).parse(await result.json()).page, notebookId: notebook.id });
  }
  return notes;
}
for (const theme of ["studio-graphite", "studio-atelier"]) {
  test(`${theme}: pending save, failed close, session and responsive tabs`, async ({ page }, info) => {
    test.setTimeout(120_000);
    const errors: string[] = [];page.on("pageerror", error => errors.push(error.message));
    const notes = await setup(page);const [first,second,third] = notes;
    await setTestTheme(page, theme);
    await page.setViewportSize({ width: 1440, height: 900 });await page.goto(`/pages/${first!.id}`);
    const title = page.getByLabel("Название страницы", { exact: true });
    await expectRestoredDocument(page, first!);
    const rowByTitle = (name: string) => page.locator(`[data-page-title="${name}"] button[title]`);
    await rowByTitle(second!.title).click();await expect(title).toHaveValue(second!.title);
    await expect(page.getByRole("tab")).toHaveCount(1);
    await rowByTitle(first!.title).dblclick();await expect(title).toHaveValue(first!.title);
    await rowByTitle(second!.title).click({ button: "middle" });await expect(title).toHaveValue(second!.title);
    await rowByTitle(third!.title).click({ button: "middle" });await expect(title).toHaveValue(third!.title);
    await expect(page.getByRole("tab")).toHaveCount(3);
    const select = (name: string) => page.getByRole("tab", { name, exact: true }).click();
    await select(first!.title);await expect(title).toHaveValue(first!.title);
    const editor = page.locator('.bn-editor[contenteditable="true"]');await editor.click();await page.keyboard.type("Saved across tabs");
    await select(second!.title);await select(third!.title);await expect(title).toHaveValue(third!.title);
    await expect.poll(async()=>JSON.stringify(await page.request.get(`/api/pages/${first!.id}`).then(r=>r.json()))).toContain("Saved across tabs");
    await select(first!.title);await expect(title).toHaveValue(first!.title);
    await page.route(`**/api/pages/${first!.id}`,route=>route.request().method()==="PATCH" ? route.fulfill({ status:503, json:{error:"Test save offline"} }) : route.continue());
    await editor.click();await page.keyboard.type(" Keep on failure");
    await page.locator(".document-tabs-strip").getByRole("button",{name:`Закрыть вкладку: ${first!.title}`,exact:true}).click();
    await expect(page.getByRole("button",{name:"Повторить сохранение",exact:true})).toBeVisible();await expect(title).toHaveValue(first!.title);await expect(page.getByRole("tab")).toHaveCount(3);
    await page.unroute(`**/api/pages/${first!.id}`);await page.getByRole("button",{name:"Повторить сохранение",exact:true}).click();
    await expect.poll(async()=>JSON.stringify(await page.request.get(`/api/pages/${first!.id}`).then(r=>r.json()))).toContain("Keep on failure");
    await page.locator(".document-tabs-strip").getByRole("button",{name:`Действия вкладки: ${first!.title}`,exact:true}).click();await page.getByRole("menuitem",{name:"Закрепить вкладку",exact:true}).click();
    await select(second!.title);await expect(title).toHaveValue(second!.title);await select(third!.title);await expect(title).toHaveValue(third!.title);
    await page.goBack();await expect(title).toHaveValue(second!.title);await page.goForward();await expect(title).toHaveValue(third!.title);
    await page.goto("/app");await expectRestoredDocument(page, third!);await expect(page.getByRole("tab")).toHaveCount(3);await expect(page.locator('.document-tab[data-pinned="true"]')).toHaveCount(1);
    await page.goto(`/pages/${first!.id}`);await expectRestoredDocument(page, first!);
    for (const [width,height] of [[1440,900],[393,873],[840,960]]) { await page.setViewportSize({width,height});await expect(title).toHaveValue(first!.title);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);await page.screenshot({path:info.outputPath(`${theme}-${width}.png`)}); }
    await page.setViewportSize({width:1440,height:900});
    expect((await page.request.delete(`/api/pages/${third!.id}`)).ok()).toBe(true);await page.goto("/app");await expectRestoredDocument(page, first!);await expect(page.getByRole("tab")).toHaveCount(2);
    expect(errors).toEqual([]);
  });
}

test("only explicit actions add tabs, and dragging a page keeps the section order", async ({ page }, info) => {
  test.setTimeout(120_000);
  const notes = await setup(page, Array.from({ length: 21 }, (_, i) => `Navigation note ${String(i).padStart(2, "0")}`));
  await setTestTheme(page, "studio-graphite");
  await page.setViewportSize({ width: 1600, height: 950 });
  const first = notes[0]!;
  await page.goto(`/app?notebook=${first.notebookId}&section=${first.sectionId}`);
  const row = (index: number) => page.locator(`[data-page-select][title="${notes[index]!.title}"]`);
  const area = page.locator('.workspace-editor-slot:visible [data-page-tab-drop]');
  const tabs = area.getByRole("tab");
  const title = page.getByRole("textbox", { name: "Название страницы", exact: true });
  const order = () => page.locator("[data-page-select]").evaluateAll(rows => rows.map(row => row.getAttribute("title")));
  await expect(row(0)).toBeVisible();
  const originalOrder = await order();
  async function dragPage(index: number, x: number, y: number, cancel = false) {
    await row(index).scrollIntoViewIfNeeded();
    const box = (await row(index).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 12 });
    await expect(area).toHaveAttribute("data-drag-over", "true");
    if (cancel) {
      await expect(area.locator('[data-insert-before="true"]')).toBeVisible();
      await page.screenshot({ path: info.outputPath("navigation-drop-indicator.png") });
      await page.keyboard.press("Escape");
    }
    await page.mouse.up();
    await expect(area).toHaveAttribute("data-drag-over", "false");
  }
  await expect(tabs).toHaveCount(0);
  const empty = (await area.boundingBox())!;
  await dragPage(0, empty.x + empty.width / 2, empty.y + 15);
  await expect(title).toHaveValue(first.title);
  for (let i = 1; i < notes.length; i++) {
    await row(i).click();
    await expect(title).toHaveValue(notes[i]!.title);
    await expect(tabs).toHaveCount(1);
  }
  await row(0).click({ button: "right" });
  const actions = page.getByRole("dialog", { name: first.title, exact: true });
  for (const name of ["Открыть справа", "Переместить выше", "Переместить ниже", "Отмена"]) await expect(actions.getByText(name, { exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("navigation-context-menu.png") });
  await actions.getByRole("button", { name: "Открыть в новой вкладке", exact: true }).click();
  await expect(actions).toBeHidden();
  await expect(tabs).toHaveCount(2);
  const beginning = (await tabs.first().boundingBox())!;
  await dragPage(1, beginning.x + 4, beginning.y + 10);
  await expect(tabs).toHaveText([notes[1]!.title, notes[20]!.title, first.title]);
  await expect(title).toHaveValue(notes[1]!.title);
  await dragPage(2, beginning.x + 4, beginning.y + 10, true);
  await expect(tabs).toHaveCount(3);
  expect(await order()).toEqual(originalOrder);
  const saved = await page.request.get(`/api/pages/${notes[1]!.id}`).then(response => response.json());
  expect(saved.page.sectionId).toBe(first.sectionId);

  const strip = area.locator(".document-tabs-strip");
  const end = (await strip.boundingBox())!;
  await tabs.first().dragTo(strip, { targetPosition: { x: end.width - 14, y: 14 } });
  await expect(tabs).toHaveText([notes[20]!.title, first.title, notes[1]!.title]);
  await row(0).click({ button: "middle" });
  await expect(title).toHaveValue(first.title);
  await expect(tabs).toHaveCount(3);
  await page.reload();
  await expect(title).toHaveValue(first.title);
  await expect(tabs).toHaveText([notes[20]!.title, first.title, notes[1]!.title]);

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Быстрый поиск", exact: true }).fill(notes[3]!.title);
  await page.getByRole("button", { name: /Расширенный поиск|Все результаты/ }).click();
  await page.locator("#workspace-search-results").getByRole("button").filter({ hasText: notes[3]!.title }).click();
  await expect(title).toHaveValue(notes[3]!.title);
  await expect(tabs).toHaveCount(3);
  const focus = page.getByRole("button", { name: "Режим фокуса", exact: true });
  const split = page.getByRole("button", { name: "Второе рабочее пространство", exact: true });
  await expect(focus).toBeVisible();
  const focusBox = (await focus.boundingBox())!;
  const splitBox = (await split.boundingBox())!;
  expect([splitBox.width, splitBox.height, splitBox.y]).toEqual([focusBox.width, focusBox.height, focusBox.y]);
  expect(splitBox.x).toBe(focusBox.x + focusBox.width);
  await page.screenshot({ path: info.outputPath("navigation-desktop.png") });
  await focus.click();
  await expect(page.getByRole("button", { name: "Выйти из режима фокуса" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await split.click();
  await expect(page.locator(".workspace-editors")).toHaveAttribute("data-two", "true");
  await row(4).click();
  await expect(page.locator('.workspace-editor-slot[data-pane="right"]').getByRole("textbox", { name: "Название страницы" })).toHaveValue(notes[4]!.title);
  await page.screenshot({ path: info.outputPath("navigation-split.png") });
  await page.locator('.workspace-editor-slot[data-pane="right"]').getByRole("button", { name: "Закрыть второе рабочее пространство" }).click();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(title).toBeVisible();
  await page.screenshot({ path: info.outputPath("navigation-mobile.png") });
  await page.getByRole("button", { name: "Страницы", exact: true }).click();
  await expect(row(0)).toBeVisible();
  await row(0).click();
  await expect(title).toHaveValue(first.title);
});

test("workspace controls stay aligned across themes and compact viewports", async ({ page }, info) => {
  test.setTimeout(120_000);
  const [note] = await setup(page, ["Workspace controls"]);
  for (const theme of THEMES) {
    await setTestTheme(page, theme);
    await page.goto(`/pages/${note!.id}`);
    await expectRestoredDocument(page, note!);
    for (const width of [360, 840, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      const focus = page.getByRole("button", { name: "Режим фокуса", exact: true });
      const split = page.getByRole("button", { name: "Второе рабочее пространство", exact: true });
      await expect(focus).toBeVisible();
      await expect(split).toBeVisible();
      const [left, right] = await page.locator(".workspace-split-actions:visible button").evaluateAll(buttons =>
        buttons.map(button => {
          const { left, right, top, width, height } = button.getBoundingClientRect();
          return { left, right, top, width, height };
        }),
      );
      expect([right!.width, right!.height, right!.top]).toEqual([left!.width, left!.height, left!.top]);
      expect(right!.left).toBe(left!.right);
      await expect.poll(() => split.evaluate(button => button.getBoundingClientRect().right)).toBeLessThanOrEqual(width + 1);
      if (width === 1600) await page.screenshot({ path: info.outputPath(`navigation-theme-${theme}.png`) });
      if (width === 840 && theme === "paper-coffee") await page.screenshot({ path: info.outputPath("navigation-tablet.png") });
    }
  }
});
