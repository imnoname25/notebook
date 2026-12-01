"use client";

import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { BookOpen, Copy, FileText, Folder, RotateCcw, X } from "lucide-react";
import { api, jsonOptions } from "@/lib/client-api";
import { ACCENT_COLORS, ACCENT_LABELS, PAGE_GRADIENT_LABELS, PAGE_GRADIENTS, resetPageAppearance, resolveAppearanceAccent } from "@/lib/content-appearance";
import { NOTEBOOK_COVER_GRADIENTS, NOTEBOOK_COVER_LABELS } from "@/lib/notebook-cover";
import { accentModes, inheritedVisualAppearance, readVisualAppearance, studioColorSchema, visualAppearanceSchema, type PageVisualAppearance, type VisualAppearance } from "@/lib/visual-appearance";
import { pageSurfaceProps, StudioIcon, studioRow } from "./studio-visual";
import { StudioIconPicker } from "./studio-icon-picker";
import { PageSurfaceControls } from "./page-surface-controls";
import type { Notebook, PageSummary, Section } from "./types";
import type { ReactNode } from "react";

type Target =
  | { kind: "notebook"; item: Notebook }
  | { kind: "section"; item: Section }
  | { kind: "page"; item: PageSummary };
type StudioLibrary = import("zod").infer<typeof import("@/lib/appearance-preferences").studioLibrarySchema>;
type Patch = Partial<PageSummary & Pick<Notebook, "coverType" | "coverValue">>;
const modeLabels = { none: "Без акцента", icon: "Цветная иконка", stripe: "Вертикальная полоса", text: "Иконка и текст", tint: "Мягкая заливка" };
const kindLabels = { notebook: "Блокнот", section: "Раздел", page: "Страница" };
const defaultGlyphs = { notebook: BookOpen, section: Folder, page: FileText };
const panelLabels = { notebook: "Оформление блокнота", section: "Оформление раздела", page: "Оформление страницы" };
const endpoints = { notebook: "notebooks", section: "sections", page: "pages" };
let copiedAppearance: VisualAppearance | undefined;

export function PersonalizationStudio({ target, parent, fallback, onClose, onSaved }: {
  target: Target;
  parent: VisualAppearance;
  fallback: ReactNode;
  onClose(): void;
  onSaved(patch: Patch): void;
}) {
  const [visual, setVisual] = useState(() => readVisualAppearance(target.item.visualAppearance));
  const [surface, setSurface] = useState(target.item);
  const [status, setStatus] = useState<"saved" | "saving" | "error">("saved");
  const [uploading, setUploading] = useState("");
  const visualRef = useRef(visual);
  const uploadPending = useRef(false);
  const [canPaste, setCanPaste] = useState(Boolean(copiedAppearance));
  const pending = useRef<Patch>({});
  const pendingLibrary = useRef<StudioLibrary>({});
  const [library, setLibrary] = useState<StudioLibrary>({});
  const touchedLibrary = useRef<StudioLibrary>({});
  useEffect(() => {
    let current = true;
    void api<{ settings: { studioLibrary: StudioLibrary } }>("/api/account/preferences").then(({ settings }) => {
      if (current) setLibrary({ ...settings.studioLibrary, ...touchedLibrary.current });
    }).catch(() => { /* Keep the current picker usable if its library cannot load. */ });
    return () => { current = false; };
  }, []);
  const saving = useRef(false);
  const sequence = useRef(Promise.resolve());
  const resolved = inheritedVisualAppearance(visual, parent);
  const DefaultIcon = defaultGlyphs[target.kind];

  function save() {
    if (saving.current) return;
    saving.current = true;
    setStatus("saving");
    sequence.current = (async () => {
      while (Object.keys(pending.current).length || Object.keys(pendingLibrary.current).length) {
        const patch = pending.current;
        pending.current = {};
        try {
          if (Object.keys(patch).length) {
            await api(`/api/${endpoints[target.kind]}/${target.item.id}`, jsonOptions("PATCH", patch));
            onSaved(patch);
          } else {
            const appearance = pendingLibrary.current;
            pendingLibrary.current = {};
            try {
              await api("/api/account/preferences", jsonOptions("PATCH", { appearance }));
            } catch (error) {
              pendingLibrary.current = { ...appearance, ...pendingLibrary.current };
              throw error;
            }
          }
        } catch {
          pending.current = { ...patch, ...pending.current };
          setStatus("error");
          return;
        }
      }
      setStatus("saved");
    })().finally(() => { saving.current = false; });
  }

  function change(patch: Patch) {
    setSurface((previous) => {
      if ("sections" in previous) {
        const { icon, ...rest } = patch;
        return { ...previous, ...rest, icon: icon ?? previous.icon };
      }
      return { ...previous, ...patch };
    });
    pending.current = { ...pending.current, ...patch };
    save();
  }

  function updateLibrary(patch: StudioLibrary) {
    touchedLibrary.current = { ...touchedLibrary.current, ...patch };
    pendingLibrary.current = { ...pendingLibrary.current, ...patch };
    setLibrary((previous) => ({ ...previous, ...patch }));
    save();
  }

  function changeVisual(next: PageVisualAppearance, patch: Patch = {}) {
    const clean = Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined));
    visualRef.current = clean;
    setVisual(clean);
    change({ ...patch, visualAppearance: clean });
  }

  async function close() {
    if (uploading || status === "error") return;
    await sequence.current;
    if (!Object.keys(pending.current).length && !Object.keys(pendingLibrary.current).length) onClose();
  }

  useEffect(() => {
    const listener = () => {
      if (!uploading && status !== "error") void sequence.current.then(() => {
        if (!Object.keys(pending.current).length && !Object.keys(pendingLibrary.current).length) onClose();
      });
    };
    window.addEventListener("notebook-studio-close", listener);
    return () => window.removeEventListener("notebook-studio-close", listener);
  }, [onClose, status, uploading]);

  async function upload(file: File, field: "cover" | "background") {
    if (uploadPending.current) return;
    uploadPending.current = true;
    setUploadError("");
    setUploading(field);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set(target.kind === "notebook" ? "notebookId" : "pageId", target.item.id);
      const { id } = await api<{ id: string }>("/api/uploads", { method: "POST", body });
      if (target.kind === "notebook") change({ coverType: "image", coverValue: null, coverUploadId: id });
      else if (field === "cover") changeVisual({ ...visualRef.current, cover: undefined }, { coverUploadId: id });
      else change({ backgroundType: "image", backgroundUploadId: id, backgroundOverlay: "medium" });
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Не удалось загрузить изображение");
    } finally { uploadPending.current = false; setUploading(""); }
  }
  const [uploadError, setUploadError] = useState("");

  return <Dialog.Root open onOpenChange={(open) => { if (!open) void close(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="studio-overlay" />
      <Dialog.Content className="personalization-studio" aria-describedby={undefined}>
        <header className="studio-panel-header">
          <div className="min-w-0">
            <Dialog.Title className="text-lg font-semibold">{panelLabels[target.kind]}</Dialog.Title>
            <p className="truncate text-sm text-muted-foreground" title={target.item.title}>{kindLabels[target.kind]} · {target.item.title}</p>
          </div>
          <Dialog.Close className="studio-button" aria-label="Закрыть" disabled={Boolean(uploading) || status === "error"}><X size={19} /></Dialog.Close>
        </header>
        <div className="studio-panel-preview">
          <span className="text-xs font-medium text-muted-foreground">Предпросмотр</span>
          {"coverUploadId" in surface && surface.coverUploadId && <div className="mt-2 h-14 rounded-t-md bg-cover bg-center" style={{ backgroundImage: `url(/api/uploads/${surface.coverUploadId})` }} />}
          {"coverType" in surface && surface.coverType === "gradient" && <div className="mt-2 h-14 rounded-t-md" data-notebook-cover={surface.coverValue} />}
          {visual.cover && <div className={`mt-2 h-14 rounded-t-md appearance-gradient-${visual.cover}`} />}
          <div className="studio-preview-row" {...studioRow(resolved)}>
            <StudioIcon value={resolved.icon} fallback={<span className="studio-icon">{resolved.icon === null ? <DefaultIcon size={17} /> : fallback}</span>} />
            <span className="studio-label truncate">{target.item.title}</span>
          </div>
          {"backgroundType" in surface && <div
            className="notebook-page-surface studio-document-preview"
            data-preview-width={visual.width}
            {...pageSurfaceProps(surface, visual, resolveAppearanceAccent(surface.color))}
          ><div>Текст страницы</div></div>}
        </div>
        <div className="studio-panel-fields">
          <StudioIconPicker value={resolved.icon} onChange={(icon) => changeVisual({ ...visual, icon })}
            recent={library.studioRecentIcons ?? []} favorites={library.studioFavoriteIcons ?? []}
            onRecents={(studioRecentIcons) => updateLibrary({ studioRecentIcons })}
            onFavorites={(studioFavoriteIcons) => updateLibrary({ studioFavoriteIcons })} />
          <StudioColor recent={library.studioRecentColors ?? []} onRecents={(studioRecentColors) => updateLibrary({ studioRecentColors })} label="Цвет иконки" value={visual.iconColor} onChange={(iconColor) => changeVisual({ ...visual, iconColor })} />
          <StudioColor recent={library.studioRecentColors ?? []} onRecents={(studioRecentColors) => updateLibrary({ studioRecentColors })} label="Цветовой акцент" value={visual.accent} onChange={(accent) => changeVisual({ ...visual, accent })} />
          <label className="studio-field">Режим выделения
            <select className="input" value={visual.mode ?? ""} onChange={(event) => {
              const mode = accentModes.find((item) => item === event.target.value);
              changeVisual({ ...visual, mode });
            }}>
              <option value="">{visual.inherit ? "От родителя" : "Стандартный"}</option>
              {accentModes.map((mode) => <option key={mode} value={mode}>{modeLabels[mode]}</option>)}
            </select>
          </label>
          {target.kind !== "notebook" && <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(visual.inherit)} onChange={(event) => changeVisual({ ...visual, inherit: event.target.checked })} /> Наследовать оформление</label>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="studio-button" onClick={() => {
              const { icon, accent, iconColor, mode, inherit } = resolved;
              copiedAppearance = visualAppearanceSchema.parse({ icon, accent, iconColor, mode, inherit });
              setCanPaste(true);
            }}><Copy size={15} /> Копировать</button>
            <button type="button" className="studio-button" disabled={!canPaste} onClick={() => {
              if (copiedAppearance) changeVisual({ ...visual, icon: undefined, accent: undefined, iconColor: undefined, mode: undefined, ...copiedAppearance, inherit: false });
            }}>Вставить</button>
            <button type="button" className="studio-button" onClick={() => changeVisual({}, target.kind === "page" ? { ...resetPageAppearance(), icon: null, coverUploadId: null } : target.kind === "section" ? { icon: null, color: "default" } : { icon: "notebook", color: "default", coverType: "none", coverValue: null, coverUploadId: null })}><RotateCcw size={15} /> Сбросить</button>
          </div>
          {target.kind === "page" && "backgroundType" in surface && <>
            <fieldset className="space-y-2 border-t pt-4">
              <legend className="font-medium">Галерея обложек</legend>
              <div className="grid grid-cols-3 gap-2">
                {PAGE_GRADIENTS.map((cover) => <button key={cover} type="button" aria-pressed={visual.cover === cover} className={`min-h-12 rounded-md px-1 text-xs font-medium text-white appearance-gradient-${cover} aria-pressed:ring-2 aria-pressed:ring-primary`} onClick={() => changeVisual({ ...visual, cover }, { coverUploadId: null })}><span className="rounded bg-black/65 px-1 py-0.5">{PAGE_GRADIENT_LABELS[cover]}</span></button>)}
              </div>
              {visual.cover && <button className="studio-button" type="button" onClick={() => changeVisual({ ...visual, cover: undefined })}>Убрать обложку из галереи</button>}
            </fieldset>
            <fieldset className="grid grid-cols-2 gap-3">
              <legend className="mb-2 font-medium">Текст страницы</legend>
              <label className="studio-field">Ширина<select className="input" aria-label="Ширина" value={visual.width ?? ""} onChange={(event) => {
                const width = (["narrow", "normal", "wide"] as const).find((item) => item === event.target.value);
                changeVisual({ ...visual, width });
              }}><option value="">Как в настройках</option><option value="narrow">Узкая</option><option value="normal">Обычная</option><option value="wide">Широкая</option></select></label>
              <label className="studio-field">Шрифт<select className="input" aria-label="Шрифт" value={visual.family ?? ""} onChange={(event) => {
                const family = (["sans", "serif", "mono"] as const).find((item) => item === event.target.value);
                changeVisual({ ...visual, family });
              }}><option value="">Как в настройках</option><option value="sans">Без засечек</option><option value="serif">С засечками</option><option value="mono">Моноширинный</option></select></label>
              <label className="studio-field">Размер текста<select className="input" aria-label="Размер текста" value={visual.size ?? ""} onChange={(event) => changeVisual({ ...visual, size: Number(event.target.value) || undefined })}><option value="">Как в настройках</option>{[13, 14, 16, 18, 20, 22, 24].map((size) => <option key={size}>{size}</option>)}</select></label>
              <label className="studio-field">Межстрочный интервал<select className="input" aria-label="Межстрочный интервал" value={visual.leading ?? ""} onChange={(event) => changeVisual({ ...visual, leading: Number(event.target.value) || undefined })}><option value="">Как в настройках</option>{[1.3, 1.5, 1.7, 2].map((leading) => <option key={leading}>{leading}</option>)}</select></label>
            </fieldset>
            <PageSurfaceControls draft={surface} persist={change} busy={uploading} upload={upload} />
          </>}
          {target.kind === "notebook" && "coverType" in surface && <fieldset className="space-y-2">
            <legend className="font-medium">Обложка блокнота</legend>
            <select className="input" aria-label="Обложка блокнота" value={surface.coverType === "gradient" ? surface.coverValue ?? "" : surface.coverType} onChange={(event) => {
              const value = event.target.value;
              if (value === "none" || value === "solid") change({ coverType: value, coverValue: value === "solid" ? target.item.color : null, coverUploadId: null });
              else if (NOTEBOOK_COVER_GRADIENTS.some((item) => item === value)) change({ coverType: "gradient", coverValue: value, coverUploadId: null });
            }}>
              <option value="none">Без обложки</option><option value="solid">Сплошной цвет</option>
              {NOTEBOOK_COVER_GRADIENTS.map((item) => <option value={item} key={item}>{NOTEBOOK_COVER_LABELS[item]}</option>)}
              {surface.coverType === "image" && <option value="image">Загруженное изображение</option>}
            </select>
            <label className="studio-field">Загрузить изображение<input type="file" className="input" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" disabled={Boolean(uploading)} onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file, "cover");
            }} /></label>
          </fieldset>}
          {uploadError && <p role="alert" className="text-destructive">{uploadError}</p>}
        </div>
        <footer className="studio-panel-footer">
          <span role="status">{uploading ? "Загрузка…" : status === "saving" ? "Сохраняется…" : status === "error" ? "Не удалось сохранить" : "Сохранено"}</span>
          {status === "error" && <><button type="button" className="studio-button" onClick={save}>Повторить</button><button type="button" className="studio-button" onClick={onClose}>Закрыть</button></>}
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function StudioColor({ label, value, recent, onRecents, onChange }: {
  label: string;
  value?: string;
  recent: string[];
  onRecents(value: string[]): void;
  onChange(value: string | undefined): void;
}) {
  const [hex, setHex] = useState("");
  function apply(color: string) {
    const next = [color, ...recent.filter((item) => item !== color)].slice(0, 7);
    onRecents(next);
    onChange(color);
  }
  return <fieldset className="space-y-2">
    <legend className="mb-1 font-medium">{label}</legend>
    <div className="flex flex-wrap gap-1">
      {ACCENT_COLORS.map((color) => <button key={color} type="button" aria-label={`${label}: ${ACCENT_LABELS[color]}`} title={ACCENT_LABELS[color]} aria-pressed={value === color} className="studio-swatch" {...studioRow({ accent: color })} onClick={() => apply(color)} />)}

    </div>
    {recent.length > 0 && <div className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-xs text-muted-foreground">Недавние</span>
      {recent.map((color) => <button key={color} type="button" aria-label={`${label}, недавний: ${color}`} title={color} aria-pressed={value === color} className="studio-swatch" {...studioRow({ accent: color })} onClick={() => apply(color)} />)}
    </div>}
    <div className="flex flex-wrap gap-2">
      <input className="input max-w-28" aria-label={`${label} HEX`} placeholder={value?.startsWith("#") ? value : "#446688"} value={hex} maxLength={7} onChange={(event) => setHex(event.target.value)} />
      <button type="button" className="studio-button" disabled={!hex.startsWith("#") || !studioColorSchema.safeParse(hex).success} onClick={() => { apply(hex.toLowerCase()); setHex(""); }}>Применить</button>
      {value !== undefined && <button type="button" className="studio-button" onClick={() => onChange(undefined)}>Убрать</button>}
    </div>
  </fieldset>;
}
