"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import {
  Bookmark,
  ChevronDown,
  Ellipsis,
  FolderPlus,
  Hash,
  Clock3,
  LayoutTemplate,
  Settings,
  Star,
  StickyNote,
  Sparkles,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ACCENT_DOT_CLASSES,
  resolveAppearanceAccent,
} from "@/lib/content-appearance";
import {
  isNotebookColor,
  isNotebookIcon,
  NOTEBOOK_COLOR_CLASSES,
  NOTEBOOK_ICON_COMPONENTS,
} from "@/lib/notebook-appearance";
import { cn } from "@/lib/utils";
import { SortableItem, SortableList } from "./sortable";
import { NativeRowDragHandle, RowSelect } from "./row-actions";
import type { Notebook, Section } from "./types";
import type { SectionAccentIntensity } from "@/lib/content-appearance";
import { notebookVisual, sectionVisual, StudioIcon, studioRow } from "./studio-visual";
import { SectionIcon } from "./section-icon";
import { t } from "@/lib/i18n/messages";
import { ensureExpandedNotebook, toggleExpandedNotebook } from "@/lib/notebook-tree-state";

type Props = {
  notebooks: Notebook[];
  nativeAndroid: boolean;
  loading?: boolean;
  error?: string;
  onRetry?(): void;
  activeNotebookId: string | null;
  activeSectionId: string | null;
  density?: "comfortable" | "compact";
  sectionAccentIntensity?: SectionAccentIntensity;
  activeDestination?: "workspace" | "today" | "stickers" | "saved";
  expansionStorageKey?: string;
  onNotebookSelect(id: string): void;
  onSectionSelect(section: Section): void;
  onAddNotebook(): void;
  onNotebookMenu(notebook: Notebook): void;
  onAddSection(notebookId: string, parentId?: string): void;
  onSectionMenu(section: Section): void;
  onNotebookReorder(ids: string[]): void;
  onSectionReorder(
    notebookId: string,
    parentId: string | null,
    ids: string[],
  ): void;
  onTrashOpen(): void;
  onTagsOpen(): void;
  onInboxOpen(): void;
  onTodayOpen(): void;
  onSavedOpen(): void;
  onFavoritesOpen?(): void;
  onRecentOpen?(): void;
  onTemplatesOpen?(): void;
  onSettingsOpen?(): void;
};

function SectionTree({
  notebookId,
  sections,
  parentId,
  activeId,
  onSelect,
  onAdd,
  onMenu,
  onReorder,
  intensity,
  notebookColor,
  ownerNotebook,
  nativeAndroid,
  actionsMode,
  depth = 0,
}: {
  notebookId: string;
  sections: Section[];
  parentId: string | null;
  activeId: string | null;
  onSelect(section: Section): void;
  onAdd(parentId: string): void;
  onMenu(section: Section): void;
  onReorder(notebookId: string, parentId: string | null, ids: string[]): void;
  intensity: SectionAccentIntensity;
  notebookColor: string;
  ownerNotebook: Notebook;
  nativeAndroid: boolean;
  actionsMode: boolean;
  depth?: number;
}) {
  const siblings = sections
    .filter((section) => section.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <SortableList
      ids={siblings.map((section) => section.id)}
      onReorder={(ids) => onReorder(notebookId, parentId, ids)}
      rowDrag
    >
      {siblings.map((section) => {
        const visual = sectionVisual(section, ownerNotebook);
        const row = studioRow(visual);
        return (
        <SortableItem id={section.id} key={section.id}>
          {({
            setNodeRef,
            style,
            attributes,
            listeners,
            isDragging,
            isOver,
          }) => (
            <div
              ref={setNodeRef}
              style={style}
              className={cn(
                isDragging && "opacity-60",
                isOver && !isDragging && "rounded-md ring-1 ring-primary/40",
              )}
            >
              <div
                {...row}
                data-nav-row="section"
                data-drop-target={isOver && !isDragging}
                data-section-color={resolveAppearanceAccent(
                  null,
                  section.color,
                  notebookColor,
                )}
                aria-current={activeId === section.id ? "page" : undefined}
                className={cn(
                  "notebook-section-row group flex items-center rounded-md text-[14px] font-medium",
                  activeId === section.id
                    ? "text-accent-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
                style={{ ...row.style, "--notebook-section-depth": depth } as CSSProperties}
              >
                {nativeAndroid && <NativeRowDragHandle listeners={listeners} />}
                <RowSelect
                  {...attributes}
                  listeners={listeners}
                  nativeAndroid={nativeAndroid}
                  actionsMode={actionsMode}
                  onActions={() => onMenu(section)}
                  data-nav-select
                  title={section.title}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-1 py-1 text-left md:min-h-9"
                  onClick={() => onSelect(section)}
                >
                  <StudioIcon value={visual.icon} fallback={<span className="studio-icon shrink-0">
                  <SectionIcon
                    value={visual.icon === null ? null : section.icon}
                    size={15}
                    className={cn(
                      "shrink-0",
                      ACCENT_DOT_CLASSES[
                        resolveAppearanceAccent(
                          null,
                          section.color,
                          notebookColor,
                        )
                      ],
                    )}
                  />
                  </span>} size={15} />
                  <span className="studio-label truncate">{section.title}</span>
                </RowSelect>
                {!nativeAndroid && <><button
                  className="flex size-11 shrink-0 items-center justify-center rounded opacity-100 hover:bg-background md:size-7 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                  aria-label={`Действия раздела ${section.title}`}
                  onClick={() => onMenu(section)}
                >
                  <Ellipsis size={14} />
                </button>
                <button
                  className="notebook-section-add mr-0.5 flex size-11 shrink-0 items-center justify-center rounded hover:bg-background md:size-7 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                  aria-label="Добавить вложенный раздел"
                  onClick={() => onAdd(section.id)}
                >
                  <FolderPlus size={14} />
                </button></>}
              </div>
              <SectionTree
                notebookId={notebookId}
                sections={sections}
                parentId={section.id}
                activeId={activeId}
                onSelect={onSelect}
                onAdd={onAdd}
                onMenu={onMenu}
                onReorder={onReorder}
                intensity={intensity}
                notebookColor={notebookColor}
                    ownerNotebook={ownerNotebook}
                nativeAndroid={nativeAndroid}
                actionsMode={actionsMode}
                depth={depth + 1}
              />
            </div>
          )}
        </SortableItem>
      ); })}
    </SortableList>
  );
}

export function NotebookSidebar(props: Props) {
  // Editor busy/outline/status commits must not rerender the entire DnD tree.
  // Forward to committed callbacks so memoization never captures stale navigation.
  const latest = useRef(props);useLayoutEffect(() => { latest.current = props; });
  const events = useMemo(() => ({
    onNotebookSelect: (id: string) => latest.current.onNotebookSelect(id),
    onSectionSelect: (section: Section) => latest.current.onSectionSelect(section),
    onAddNotebook: () => latest.current.onAddNotebook(),
    onNotebookMenu: (book: Notebook) => latest.current.onNotebookMenu(book),
    onAddSection: (id: string, parent?: string) => latest.current.onAddSection(id, parent),
    onSectionMenu: (section: Section) => latest.current.onSectionMenu(section),
    onNotebookReorder: (ids: string[]) => latest.current.onNotebookReorder(ids),
    onSectionReorder: (id: string, parent: string | null, ids: string[]) => latest.current.onSectionReorder(id, parent, ids),
    onTrashOpen: () => latest.current.onTrashOpen(), onTagsOpen: () => latest.current.onTagsOpen(),
    onInboxOpen: () => latest.current.onInboxOpen(), onTodayOpen: () => latest.current.onTodayOpen(),
    onSavedOpen: () => latest.current.onSavedOpen(),
    onFavoritesOpen: () => latest.current.onFavoritesOpen?.(), onRecentOpen: () => latest.current.onRecentOpen?.(),
    onTemplatesOpen: () => latest.current.onTemplatesOpen?.(), onSettingsOpen: () => latest.current.onSettingsOpen?.(),
    onRetry: () => latest.current.onRetry?.(),
  }), []);
  return <MemoNotebookSidebar {...props} {...events}
    onFavoritesOpen={props.onFavoritesOpen ? events.onFavoritesOpen : undefined} onRecentOpen={props.onRecentOpen ? events.onRecentOpen : undefined}
    onTemplatesOpen={props.onTemplatesOpen ? events.onTemplatesOpen : undefined} onSettingsOpen={props.onSettingsOpen ? events.onSettingsOpen : undefined}/>;
}
const MemoNotebookSidebar = memo(NotebookSidebarTree);
function NotebookSidebarTree(props: Props) {
  const [actionsMode, setActionsMode] = useState(false);
  const ordered = [...props.notebooks].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(props.activeNotebookId ? [props.activeNotebookId] : []),
  );
  const storageKey = props.expansionStorageKey ?? "notebook:expanded-notebooks";

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const stored = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]") as unknown;
        if (!Array.isArray(stored)) return;
        const valid = new Set(stored.filter((id): id is string => typeof id === "string"));
        if (props.activeNotebookId) valid.add(props.activeNotebookId);
        setExpandedIds(valid);
      } catch {
        // Presentation state must never block the notebook tree.
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [props.activeNotebookId, storageKey]);

  function persistExpanded(next: Set<string>) {
    setExpandedIds(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch {
      // Persistence is optional; the in-memory tree remains fully usable.
    }
  }

  function toggleExpanded(id: string) {
    persistExpanded(toggleExpandedNotebook(expandedIds, id));
  }

  function selectNotebook(id: string) {
    if (!expandedIds.has(id)) persistExpanded(ensureExpandedNotebook(expandedIds, id));
    props.onNotebookSelect(id);
  }
  return (
    <aside
      id="workspace-sidebar-panel"
      data-density={props.density}
      data-section-intensity={props.sectionAccentIntensity ?? "moderate"}
      className="notebook-sidebar flex h-full min-h-0 flex-col bg-sidebar p-2 md:border-r md:border-border/60"
    >
      <p className="notebook-navigation-label px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t("navigation.main")}</p>
      <button aria-current={props.activeDestination === "today" ? "page" : undefined} className={cn("mb-0.5 flex min-h-11 items-center gap-3 rounded-lg px-3 text-[14px] font-medium transition md:min-h-10", props.activeDestination === "today" ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground")} onClick={props.onTodayOpen}>
        <Sparkles size={18} />
        {t("today.title")}
      </button>
      <button aria-current={props.activeDestination === "saved" ? "page" : undefined} className={cn("mb-0.5 flex min-h-11 items-center gap-3 rounded-lg px-3 text-[14px] font-medium transition md:min-h-10", props.activeDestination === "saved" ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground")} onClick={props.onSavedOpen}>
        <Bookmark size={17} aria-hidden="true"/>
        {t("saved.title")}
      </button>
      <button aria-current={props.activeDestination === "stickers" ? "page" : undefined} className={cn("mb-3 flex min-h-11 items-center gap-3 rounded-lg px-3 text-[14px] font-medium transition md:min-h-10", props.activeDestination === "stickers" ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground")} onClick={props.onInboxOpen}>
        <StickyNote size={18}/>
        {t("quickNotes.inbox")}
      </button>
      {props.onFavoritesOpen && <button className="notebook-destination" onClick={props.onFavoritesOpen}><Star size={16}/><span>{t("overview.favorites")}</span></button>}
      {props.onRecentOpen && <button className="notebook-destination" onClick={props.onRecentOpen}><Clock3 size={16}/><span>{t("overview.recent")}</span></button>}
      <div className="notebook-navigation-heading mb-1 flex min-h-11 items-center justify-between px-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {t("navigation.notebooks")}
        </p>
        {props.nativeAndroid && <Button variant="ghost" size="sm" className="min-h-11 aria-pressed:bg-accent" aria-pressed={actionsMode} onClick={() => setActionsMode(value => !value)}>Действия разделов</Button>}
        <Button
          variant="ghost"
          size="icon"
          className="size-11 md:size-8"
          onClick={props.onAddNotebook}
          aria-label="Добавить блокнот"
        >
          <Plus size={16} />
        </Button>
      </div>
      <div className="notebook-navigation-tree min-h-0 flex-1 space-y-1 overflow-y-auto">
        {props.error && <div role="status" className="px-3 py-2 text-sm text-muted-foreground">{props.error} <button className="underline" onClick={props.onRetry}>Повторить</button></div>}
        {props.loading && ordered.length === 0 && <p role="status" className="p-3 text-sm text-muted-foreground">Загрузка блокнотов…</p>}
        {!props.loading && !props.error && ordered.length === 0 && (
          <div className="p-3 text-sm text-muted-foreground">
            <p className="mb-3">Здесь появятся ваши блокноты.</p>
            <Button size="sm" onClick={props.onAddNotebook}>
              <Plus size={14} />
              Создать блокнот
            </Button>
          </div>
        )}
        <SortableList
          ids={ordered.map((item) => item.id)}
          onReorder={props.onNotebookReorder}
          rowDrag
        >
          {ordered.map((notebook) => {
            const visual = notebookVisual(notebook);
            const active = notebook.id === props.activeNotebookId;
            const expanded = expandedIds.has(notebook.id);
            const DefaultNotebookIcon = NOTEBOOK_ICON_COMPONENTS.notebook;
            const Icon =
              NOTEBOOK_ICON_COMPONENTS[
                isNotebookIcon(notebook.icon) ? notebook.icon : "notebook"
              ];
            const color =
              NOTEBOOK_COLOR_CLASSES[
                isNotebookColor(notebook.color) ? notebook.color : "slate"
              ];
            return (
              <SortableItem id={notebook.id} key={notebook.id}>
                {({
                  setNodeRef,
                  style,
                  attributes,
                  listeners,
                  isDragging,
                  isOver,
                }) => (
                  <section
                    ref={setNodeRef}
                    style={style}
                    data-notebook-title={notebook.title}
                    data-notebook-color={notebook.color}
                    data-notebook-icon={notebook.icon}
                    className={cn(
                      isDragging && "opacity-60",
                      isOver &&
                        !isDragging &&
                        "rounded-md ring-1 ring-primary/40",
                    )}
                  >
                    <div
                      {...studioRow(visual)}
                      data-nav-row="notebook"
                      data-drop-target={isOver && !isDragging}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "notebook-notebook-row group flex items-center rounded-md",
                        active
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "hover:bg-sidebar-accent/60",
                      )}
                    >
                      <button
                        className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background/70 md:size-9"
                        data-nav-toggle
                        aria-label={expanded ? t("navigation.collapseNotebook") : t("navigation.expandNotebook")}
                        aria-expanded={expanded}
                        onClick={() => toggleExpanded(notebook.id)}
                      >
                        <ChevronDown size={15} className="notebook-tree-chevron" data-expanded={expanded} />
                      </button>
                      <button
                        {...attributes}
                        {...listeners}
                        data-nav-select
                        title={notebook.title}
                        aria-label={notebook.title}
                        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-1 text-left text-[15px] font-semibold md:min-h-10"
                        onClick={() => selectNotebook(notebook.id)}
                      >
                        <span
                          className={cn(
                            "flex size-6 shrink-0 items-center justify-center rounded text-white",
                            visual.mode === undefined && (!visual.iconColor || visual.iconColor === "default") ? color : "studio-icon",
                          )}
                        >
                          <StudioIcon value={visual.icon} fallback={visual.icon === null ? <DefaultNotebookIcon size={14} /> : <Icon size={14} />} size={14} />
                        </span>
                        <span className="studio-label min-w-0 flex-1 truncate">{notebook.title}</span>
                        <span className="notebook-nav-count" aria-hidden="true" title={`${notebook.sections.length} разделов`}>{notebook.sections.length}</span>
                      </button>
                      <button
                        className="mr-0.5 flex size-11 shrink-0 items-center justify-center rounded hover:bg-background md:size-8 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                        aria-label={`Действия блокнота ${notebook.title}`}
                        onClick={() => props.onNotebookMenu(notebook)}
                      >
                        <Ellipsis size={15} />
                      </button>
                    </div>
                    <div className="notebook-tree-expansion" data-expanded={expanded} inert={!expanded} aria-hidden={!expanded}>
                      <div className="notebook-tree-children">
                        <SectionTree
                          notebookId={notebook.id}
                          sections={notebook.sections}
                          parentId={null}
                          activeId={props.activeSectionId}
                          onSelect={props.onSectionSelect}
                          onAdd={(parent) =>
                            props.onAddSection(notebook.id, parent)
                          }
                          onMenu={section => { setActionsMode(false); props.onSectionMenu(section); }}
                          onReorder={props.onSectionReorder}
                          intensity={props.sectionAccentIntensity ?? "moderate"}
                          notebookColor={notebook.color}
                          ownerNotebook={notebook}
                          nativeAndroid={props.nativeAndroid}
                          actionsMode={actionsMode}
                        />
                        <button
                          className="ml-6 mt-0.5 flex min-h-11 items-center gap-2 rounded-md px-2 text-[13.5px] text-muted-foreground hover:bg-accent hover:text-foreground md:min-h-9"
                          onClick={() => props.onAddSection(notebook.id)}
                        >
                          <Plus size={14} />
                          Новый раздел
                        </button>
                      </div>
                    </div>
                  </section>
                )}
              </SortableItem>
            );
          })}
        </SortableList>
      </div>
      <div className="notebook-navigation-tools mt-1 grid grid-cols-2 gap-1 border-t border-border/50 pt-1">
        <button className="flex min-h-10 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground" onClick={props.onTagsOpen}><Hash size={16}/>{t("tags.title")}</button>
        {props.onTemplatesOpen && <button className="notebook-destination" onClick={props.onTemplatesOpen}><LayoutTemplate size={16}/><span>Шаблоны</span></button>}
        <button className="flex min-h-10 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground" onClick={props.onTrashOpen}><Trash2 size={16}/>Корзина</button>
        {props.onSettingsOpen && <button className="notebook-destination" aria-label="Настройки приложения" onClick={props.onSettingsOpen}><Settings size={16}/><span>Настройки</span></button>}
      </div>
    </aside>
  );
}
