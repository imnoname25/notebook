"use client";

import type { DocumentSearchRequest } from "@/lib/document-search";
import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { ArrowLeft, FileText, ListTree, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n/messages";
import { notebookVisual, pageVisual, sectionVisual, StudioIcon, studioRow } from "./studio-visual";
import { resolveAppearanceAccent } from "@/lib/content-appearance";
import type {
  EditorSaveController,
  Notebook,
  PageDocument,
  Section,
} from "./types";
import type { PageOutlineItem } from "@/lib/page-outline";
import { OutlineList } from "./page-outline";
import { unsupportedEditorBlocks } from "@/lib/editor-compatibility";

const RichTextEditor = dynamic(
  () => import("./rich-text-editor").then((module) => module.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <Loader2 className="animate-spin" />
      </div>
    ),
  },
);

export function EditorPane({
  userId,
  page,
  notebook,
  section,
  loading,
  editorEpoch,
  onBack,
  onSaved,
  onController,
  onNotebookClick,
  onSectionClick,
  onInternalNavigate,
  onAdjacentNavigate,
  outline,
  outlineVisible,
  onOutlineChange,
  onOutlineToggle,
  onOutlineSelect,
  onCreatePage,
  documentTabs,
  emptyContent,
  searchMatch,
  onSearchMatchClose,
  paneId,
  paneActive,
  navigationBusy,
}: {
  userId: string;
  page: PageDocument | null;
  notebook: Notebook | null;
  section: Section | null;
  loading: boolean;
  editorEpoch: number;
  onBack(): void;
  onSaved(page: PageDocument): void;
  onController(controller: EditorSaveController | null): void;
  onNotebookClick(): void;
  onSectionClick(): void;
  onAdjacentNavigate?(pageId: string): Promise<void>;
  onInternalNavigate(pageId: string, blockId?: string): Promise<void>;
  outline: PageOutlineItem[];
  outlineVisible: boolean;
  onOutlineChange(items: PageOutlineItem[]): void;
  onOutlineToggle(): void;
  onOutlineSelect(id: string): void;
  onCreatePage(): void;
  documentTabs?: ReactNode;
  emptyContent?: ReactNode;
  searchMatch?: DocumentSearchRequest | null;
  onSearchMatchClose(): void;
  paneId?: string;
  paneActive?: boolean;
  navigationBusy?: boolean;
}) {
  const visual = page ? pageVisual(page, notebook ?? undefined) : {};
  const unsupported = page ? unsupportedEditorBlocks(page.content) : [];
  return (
    <main className="notebook-editor-pane flex h-full min-h-0 min-w-0 flex-col bg-card shadow-[inset_1px_0_0_color-mix(in_srgb,var(--border)_45%,transparent)]">
      {documentTabs}
      {!page && <div className="notebook-editor-back notebook-no-print flex h-16 shrink-0 items-center border-b border-border/50 px-2 md:hidden">
        <Button variant="ghost" className="h-12 px-3 text-base" onClick={onBack}>
          <ArrowLeft size={22} />
          Страницы
        </Button>
      </div>}
      {page && (
        <nav
          aria-label="Хлебные крошки"
        className="notebook-breadcrumbs notebook-no-print flex min-w-0 items-center gap-1.5 overflow-hidden border-b border-border/45 bg-card/80 px-4 py-2 text-[13.5px] text-muted-foreground/90 backdrop-blur md:px-12 md:text-[13px]"
        >
          <button type="button" className="notebook-breadcrumb-back flex size-11 shrink-0 items-center justify-center rounded hover:bg-accent md:hidden" aria-label="Страницы" onClick={onBack}><ArrowLeft size={18}/></button>
          <button
          className="flex max-w-[38%] items-center gap-1 truncate hover:text-foreground md:max-w-[28%]"
            title={notebook?.title}
            onClick={onNotebookClick}
          >
            {notebook && <StudioIcon value={notebookVisual(notebook).icon} size={14} />}
            <span className="truncate">{notebook?.title}</span>
          </button>
          <span aria-hidden="true" className="text-muted-foreground/60">
            /
          </span>
        <span aria-hidden="true" className="md:hidden">…</span>
        <button
          className="hidden max-w-[28%] items-center gap-1 truncate hover:text-foreground md:flex"
            title={section?.title}
            onClick={onSectionClick}
          >
            {section && <StudioIcon value={sectionVisual(section, notebook ?? undefined).icon} size={14} />}
            <span className="truncate">{section?.title}</span>
          </button>
          <span aria-hidden="true" className="text-muted-foreground/60">
            /
          </span>
          <span {...studioRow(visual)}><StudioIcon value={visual.icon} fallback={visual.icon === null ? <FileText size={14} /> : page.icon} size={14} /></span>
          <span
            className="min-w-0 truncate font-medium text-foreground/85"
            title={page.title}
          >
            {page.title}
          </span>
          <div className="notebook-document-actions ml-auto flex shrink-0 items-center">
            {outline.length > 0 && <button type="button" onClick={onOutlineToggle} className="flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-accent" aria-label={t("outline.title")} aria-pressed={outlineVisible}><ListTree size={17}/></button>}
          </div>
        </nav>
      )}
      {loading ? (
        <div className="flex flex-1 items-center justify-center text-muted-foreground">
          <Loader2 className="animate-spin" />
        </div>
      ) : page ? (
        <div id={paneId ? `notebook-document-panel-${paneId}` : "notebook-document-panel"} role={documentTabs && page ? "tabpanel" : undefined} aria-labelledby={documentTabs && page ? `document-tab-${page.id}` : undefined} className="notebook-document-layout flex min-h-0 min-w-0 flex-1">
          {unsupported.length ? <section className="min-w-0 flex-1 overflow-y-auto p-6" role="status">
            <h2 className="font-semibold">Документ содержит неподдерживаемые блоки</h2>
            <p className="mt-2 break-words text-sm">{unsupported.join(", ")}</p>
            <p className="mt-2 text-sm text-muted-foreground">Редактирование приостановлено, чтобы сохранить исходные данные. Используйте совместимую версию редактора или экспортируйте оригинал.</p>
            <a className="mt-4 inline-block underline" href={`/api/data/export/page/${page.id}?format=json`}>Экспорт исходного JSON</a>
          </section> : <RichTextEditor
            userId={userId}
            key={`${page.id}:${editorEpoch}`}
            page={page}
            paneActive={paneActive}
            onAdjacentNavigate={onAdjacentNavigate}
            searchMatch={searchMatch}
            onSearchMatchClose={onSearchMatchClose}
            navigationBusy={navigationBusy}
            resolvedAccent={resolveAppearanceAccent(page.color, section?.color, notebook?.color)}
            onSaved={onSaved}
            onController={onController}
            onInternalNavigate={onInternalNavigate}
            onOutlineChange={onOutlineChange}
          />}
          {outlineVisible && outline.length > 0 && <aside className="notebook-document-context notebook-no-print hidden w-56 shrink-0 overflow-y-auto border-l border-border/50 p-3 lg:block"><p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("outline.title")}</p><OutlineList items={outline} onSelect={onOutlineSelect}/></aside>}
        </div>
      ) : emptyContent ? (
        <div className="min-h-0 flex-1">{emptyContent}</div>
      ) : (
        <div id={paneId ? `notebook-document-panel-${paneId}` : "notebook-document-panel"} role={documentTabs ? "tabpanel" : undefined} aria-label="Выберите доступный документ" className="flex flex-1 items-center justify-center p-8 text-center">
          <div className="max-w-xs">
            <span className="mx-auto flex size-11 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <FileText size={20} />
            </span>
            <h2 className="mt-4 font-semibold">{t("empty.selectPage")}</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {t("empty.selectPageDescription")}
            </p>
            {section && <Button className="mt-5" onClick={onCreatePage}><Plus size={16}/>{t("empty.createPage")}</Button>}
          </div>
        </div>
      )}
    </main>
  );
}
