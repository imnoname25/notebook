import { devices, expect, test } from "@playwright/test";
import { setTestTheme } from "./theme-fixture";

test.use({ actionTimeout: 15_000 });

test("Studio saves page identity and typography across browser contexts", async ({ page, browser }, testInfo) => {
  await page.goto("/");
  await page.getByLabel("Email").fill("admin@example.test");
  await page.getByLabel("Пароль").fill("correct horse battery staple");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);

  const book = await page.request.post("/api/notebooks", { data: { title: "Технические заметки" } });
  expect(book.ok()).toBe(true);
  const { notebook } = await book.json();
  const group = await page.request.post("/api/sections", { data: { notebookId: notebook.id, title: "Инфраструктура" } });
  expect(group.ok()).toBe(true);
  const { section } = await group.json();
  const sectionAppearance = await page.request.patch(`/api/sections/${section.id}`, {
    data: { visualAppearance: { icon: "lucide:server", accent: "teal", mode: "stripe" } },
  });
  expect(sectionAppearance.ok()).toBe(true);
  const created = await page.request.post("/api/pages", { data: { sectionId: section.id, title: "Домашняя лаборатория" } });
  expect(created.ok()).toBe(true);
  const { page: document } = await created.json();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setTestTheme(page, "light");

  async function previewContrast() {
    return page.locator(".studio-preview-row .studio-label").evaluate((label) => {
      const canvas = window.document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d")!;
      const luminance = (color: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((byte) => {
          const value = byte / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      };
      const foreground = luminance(getComputedStyle(label).color);
      const background = luminance(getComputedStyle(label.closest(".studio-panel-preview")!).backgroundColor);
      return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
    });
  }

  async function openStudio() {
    await page.goto(`/pages/${document.id}`);
    await page.getByRole("button", { name: "Действия страницы Домашняя лаборатория" }).click();
    await page.getByRole("button", { name: "Оформление", exact: true }).click();
    return page.getByRole("dialog", { name: "Оформление страницы" });
  }

  let studio = await openStudio();
  await expect(page.locator("html")).toHaveClass(/(?:^|\s)light(?:\s|$)/);
  await studio.getByLabel("Наследовать оформление").check();
  await expect(studio.locator(".studio-preview-row")).toHaveAttribute("data-studio-mode", "stripe");
  await studio.getByLabel("Поиск иконок").fill("база данных");
  await studio.getByRole("button", { name: "Database База" }).click();
  await studio.getByRole("button", { name: "Избранная иконка" }).click();
  await studio.getByLabel("Поиск иконок").clear();
  for (const category of ["Избранные", "Недавние"]) {
    await studio.getByLabel("Категория иконок").selectOption(category);
    await expect(studio.getByRole("button", { name: "Database База" })).toBeVisible();
  }
  await studio.getByLabel("Категория иконок").selectOption("Все");
  await studio.getByRole("button", { name: "Цветовой акцент: Голубой" }).click();
  for (const mode of ["none", "icon", "stripe", "text", "tint"]) {
    await studio.getByLabel("Режим выделения").selectOption(mode);
    await expect(studio.locator(".studio-preview-row")).toHaveAttribute("data-studio-mode", mode);
    if (mode === "text") expect(await previewContrast()).toBeGreaterThanOrEqual(4.5);
  }
  await studio.getByLabel("Шрифт", { exact: true }).selectOption("serif");
  await studio.getByLabel("Ширина", { exact: true }).selectOption("narrow");
  await studio.getByRole("button", { name: "Океан", exact: true }).first().click();
  await expect(studio.getByRole("status")).toHaveText("Сохранено");
  const saved = await page.request.get(`/api/pages/${document.id}`);
  expect((await saved.json()).page).toMatchObject({
    revision: document.revision,
    content: document.content,
    visualAppearance: { icon: "lucide:database", inherit: true, mode: "tint", family: "serif", width: "narrow", cover: "ocean" },
  });
  await studio.locator(".studio-panel-fields").evaluate((element) => { element.scrollTop = 0; });
  await page.screenshot({ path: testInfo.outputPath("studio-light.png") });
  await studio.getByRole("button", { name: "Закрыть" }).click();

  const second = await browser.newContext({ ...devices["Pixel 7"], storageState: await page.context().storageState() });
  try {
    const other = await second.newPage();
    await other.goto(`/pages/${document.id}`);
    await expect(other.locator(".notebook-page-surface")).toHaveAttribute("data-page-font", "serif");
    await expect(other.locator(".notebook-editor")).toHaveAttribute("data-content-width", "narrow");
    await expect(other.locator(".notebook-page-cover")).toBeVisible();
  } finally { await second.close(); }

  await page.emulateMedia({ media: "print" });
  const pdf = await page.pdf();
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  await page.emulateMedia({ media: "screen" });
  await setTestTheme(page, "dark");
  studio = await openStudio();
  await expect(page.locator("html")).toHaveClass(/(?:^|\s)dark(?:\s|$)/);
  await expect(studio.locator(".studio-preview-row")).toHaveAttribute("data-studio-mode", "tint");
  await studio.getByLabel("Режим выделения").selectOption("text");
  expect(await previewContrast()).toBeGreaterThanOrEqual(4.5);
  await studio.getByLabel("Режим выделения").selectOption("tint");
  await expect(studio.getByRole("status")).toHaveText("Сохранено");
  await page.screenshot({ path: testInfo.outputPath("studio-dark.png") });
  for (const width of [360, 390, 840]) {
    await page.setViewportSize({ width, height: 850 });
    const panel = await studio.boundingBox();
    expect(panel?.width).toBeLessThanOrEqual(width);
    await expect(studio.getByRole("status")).toBeVisible();
    if (width === 360 || width === 840) await page.screenshot({ path: testInfo.outputPath(`studio-${width}.png`) });
  }
});
