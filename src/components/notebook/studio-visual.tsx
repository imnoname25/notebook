"use client";

import { Suspense, lazy, type CSSProperties, type ReactNode } from "react";
import { readVisualAppearance, inheritedVisualAppearance, resolveSectionVisual, type VisualAppearance } from "@/lib/visual-appearance";
import {
  ACCENT_COLORS, PAGE_BACKGROUND_OVERLAYS, PAGE_BACKGROUND_POSITIONS, PAGE_BACKGROUND_TYPES,
  PAGE_GRADIENTS, PAGE_PATTERNS, valueFromAllowlist, type AccentColor,
} from "@/lib/content-appearance";
import type { Notebook, Section, PageSummary } from "./types";

const LucideGlyph = lazy(async () => {
  const { studioGlyphs } = await import("./studio-glyphs");
  return { default: function Glyph({ id, size }: { id: string; size: number }) {
    const Icon = studioGlyphs[id as keyof typeof studioGlyphs];
    return Icon ? <Icon size={size} /> : null;
  } };
});

export function StudioIcon({ value, fallback, size = 17 }: {
  value?: string | null;
  fallback?: ReactNode;
  size?: number;
}) {
  if (!value && fallback == null) return null;
  return <span aria-hidden="true" className="studio-icon" data-studio-icon={value}>
    {value?.startsWith("lucide:") ? <Suspense fallback={fallback}><LucideGlyph id={value.slice(7)} size={size} /></Suspense> : value || fallback}
  </span>;
}

export function studioRow(appearance: VisualAppearance) {
  function token(color?: string) {
    return !color || color === "default" ? "var(--foreground)" : color.startsWith("#") ? color : `var(--appearance-${color}, var(--primary))`;
  }
  return {
    "data-studio-mode": appearance.mode,
    "data-studio-icon-color": appearance.iconColor && appearance.iconColor !== "default" ? "" : undefined,
    style: {
      "--studio-accent": token(appearance.accent),
      "--studio-icon-color": token(appearance.iconColor ?? appearance.accent),
    } as CSSProperties,
  };
}

export function notebookVisual(notebook: Notebook) {
  return readVisualAppearance(notebook.visualAppearance);
}

export function sectionVisual(section: Section, notebook?: Notebook): VisualAppearance {
  return notebook
    ? resolveSectionVisual(section, notebook.sections, notebookVisual(notebook))
    : readVisualAppearance(section.visualAppearance);
}

export function pageVisual(page: Pick<PageSummary, "visualAppearance"> & { sectionId?: string }, notebook?: Notebook): VisualAppearance {
  const section = notebook?.sections.find((item) => item.id === page.sectionId);
  return inheritedVisualAppearance(readVisualAppearance(page.visualAppearance), section ? sectionVisual(section, notebook) : {});
}


export function pageSurfaceProps(page: PageSummary, visual: ReturnType<typeof readVisualAppearance>, accent: AccentColor) {
  const backgroundColor = valueFromAllowlist(page.backgroundColor, ACCENT_COLORS, "default");
  return {
    "data-background-type": valueFromAllowlist(page.backgroundType, PAGE_BACKGROUND_TYPES, "default"),
    "data-background-color": backgroundColor === "default" ? accent : backgroundColor,
    "data-background-gradient": valueFromAllowlist(page.backgroundGradient, PAGE_GRADIENTS, "dusk"),
    "data-background-pattern": valueFromAllowlist(page.backgroundPattern, PAGE_PATTERNS, "plain"),
    "data-background-position": valueFromAllowlist(page.backgroundPosition, PAGE_BACKGROUND_POSITIONS, "center"),
    "data-background-overlay": valueFromAllowlist(page.backgroundOverlay, PAGE_BACKGROUND_OVERLAYS, "medium"),
    "data-page-accent": accent,
    "data-appearance-preset": page.appearancePreset ?? "custom",
    "data-page-font": visual.family,
    style: {
      "--page-studio-size": visual.size ? `${visual.size}px` : undefined,
      "--page-studio-leading": visual.leading,
      "--notebook-page-background-image": page.backgroundType === "image" && page.backgroundUploadId
        ? `url(/api/uploads/${page.backgroundUploadId})` : undefined,
    } as CSSProperties,
  };
}
