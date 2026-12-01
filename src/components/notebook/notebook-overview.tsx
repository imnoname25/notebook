"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { ArrowLeft, Clock3, Loader2, Plus, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import { ACCENT_DOT_CLASSES, resolveAppearanceAccent } from "@/lib/content-appearance";
import { isNotebookColor, isNotebookIcon, NOTEBOOK_COLOR_CLASSES, NOTEBOOK_ICON_COMPONENTS } from "@/lib/notebook-appearance";
import { t } from "@/lib/i18n/messages";
import { cn } from "@/lib/utils";
import { notebookVisual, pageVisual, sectionVisual, StudioIcon, studioRow } from "./studio-visual";
import { SectionIcon } from "./section-icon";
import type { Notebook, Section } from "./types";

export type OverviewPage = {
  visualAppearance?: unknown;
  id: string;
  title: string;
  icon: string | null;
  sectionId: string;
  sectionTitle: string;
  updatedAt: string;
  lastOpenedAt?: string;
};
type OverviewData = {
  notebook: Notebook & { pageCount: number; updatedAt: string };
  sections: Array<Section & { pageCount: number }>;
  favorites: OverviewPage[];
  recent: OverviewPage[];
};

export function NotebookOverview({ notebook, revision, onSection, onPage, onAddSection, onError, onBack }: {
  notebook: Notebook;
  revision: number;
  onSection(section: Section): void;
  onPage(pageId: string): void;
  onAddSection(): void;
  onError(error: unknown): void;
  onBack(): void;
}) {
  const [response, setResponse] = useState<{ key: string; data: OverviewData } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void api<OverviewData>(`/api/notebooks/${notebook.id}/overview`, { signal: controller.signal })
      .then((data) => setResponse({ key: `${notebook.id}:${revision}`, data }))
      .catch((error: Error) => { if (error.name !== "AbortError") onError(error); });
    return () => controller.abort();
  }, [notebook.id, onError, revision]);

  const data = response?.key === `${notebook.id}:${revision}` ? response.data : null;
  const Icon = NOTEBOOK_ICON_COMPONENTS[isNotebookIcon(notebook.icon) ? notebook.icon : "notebook"];
  const color = isNotebookColor(notebook.color) ? notebook.color : "slate";
  if (!data) return <div className="flex h-full items-center justify-center"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  const sections = data.sections.map((item) => ({ ...item, ...notebook.sections.find((section) => section.id === item.id) }));
  const visual = notebookVisual(notebook);
  return (
    <main className="h-full min-h-0 overflow-y-auto bg-card px-5 pb-7 md:px-10 md:py-10">
      <div className="-mx-3 mb-3 flex h-14 items-center md:hidden"><Button variant="ghost" className="h-12 px-3 text-base" onClick={onBack}><ArrowLeft size={22}/>{t("quick.notebooks")}</Button></div>
      <div className="max-w-5xl">
        <header
          data-notebook-cover={notebook.coverType === "gradient" ? notebook.coverValue : undefined}
          className={cn("notebook-overview-cover relative flex min-h-32 items-end gap-4 overflow-hidden rounded-2xl border border-border/50 p-5 md:min-h-44 md:p-7", notebook.coverType === "none" && "bg-card", notebook.coverType === "solid" && NOTEBOOK_COLOR_CLASSES[color])}
        >
          {notebook.coverType === "image" && notebook.coverUploadId && <Image unoptimized fill sizes="(min-width: 768px) 70vw, 100vw" src={`/api/uploads/${notebook.coverUploadId}`} alt="" className="object-cover"/>}
          {notebook.coverType !== "none" && <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/5"/>}
          <span {...studioRow(visual)} className={cn("relative flex size-14 shrink-0 items-center justify-center rounded-xl text-white shadow-sm", NOTEBOOK_COLOR_CLASSES[color])}><StudioIcon value={visual.icon} fallback={<Icon size={28} />} size={28} /></span>
          <div className={cn("relative min-w-0", notebook.coverType !== "none" && "text-white")}><p className={cn("text-sm", notebook.coverType === "none" ? "text-muted-foreground" : "text-white/75")}>{t("overview.title")}</p><h1 className="truncate text-2xl font-semibold tracking-tight md:text-3xl">{notebook.title}</h1><p className={cn("mt-1 text-sm", notebook.coverType === "none" ? "text-muted-foreground" : "text-white/75")}>{data?.notebook.pageCount ?? 0} {t("overview.pages")}</p></div>
        </header>
        <OverviewSection title={t("overview.sections")} action={<Button variant="ghost" size="sm" onClick={onAddSection}><Plus size={16} />{t("overview.createSection")}</Button>}>
          {sections.length ? <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{sections.map((section) => <button {...studioRow(sectionVisual(section, notebook))} key={section.id} onClick={() => onSection(section)} className="group flex min-h-14 items-center gap-3 rounded-lg border border-border/50 px-3 text-left hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><StudioIcon value={sectionVisual(section, notebook).icon} size={19} fallback={<span className="studio-icon"><SectionIcon value={section.icon} size={19} className={cn("shrink-0", ACCENT_DOT_CLASSES[resolveAppearanceAccent(null, section.color, notebook.color)])}/></span>} /><span className="min-w-0 flex-1"><span className="studio-label block truncate font-medium" title={section.title}>{section.title}</span><span className="text-xs text-muted-foreground">{section.pageCount} {t("overview.pages")}</span></span></button>)}</div> : <Empty text={t("overview.noSections")} />}
        </OverviewSection>
        {!!data?.favorites.length && <OverviewSection title={t("overview.favorites")} icon={<Star size={16} />}><PageRows pages={data.favorites} notebook={notebook} onPage={onPage} /></OverviewSection>}
        <OverviewSection title={t("overview.recent")} icon={<Clock3 size={16} />}>
          {data?.recent.length ? <PageRows pages={data.recent} notebook={notebook} onPage={onPage} /> : <Empty text={t("overview.noRecent")} />}
        </OverviewSection>
      </div>
    </main>
  );
}

function OverviewSection({ title, icon, action, children }: { title: string; icon?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return <section className="mt-8"><div className="mb-3 flex min-h-9 items-center gap-2"><span className="text-muted-foreground">{icon}</span><h2 className="font-semibold">{title}</h2><span className="ml-auto">{action}</span></div>{children}</section>;
}
function PageRows({ pages, notebook, onPage }: { pages: OverviewPage[]; notebook: Notebook; onPage(id: string): void }) {
  return <div className="divide-y divide-border/40 rounded-lg border border-border/50">{pages.map((page) => <button {...studioRow(pageVisual(page, notebook))} key={page.id} onClick={() => onPage(page.id)} className="flex min-h-14 w-full items-center gap-3 px-3 text-left hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"><span className="w-6 shrink-0 text-center text-lg"><StudioIcon value={pageVisual(page, notebook).icon} fallback={page.icon} /></span><span className="min-w-0 flex-1"><span className="block truncate font-medium" title={page.title}>{page.title}</span><span className="block truncate text-xs text-muted-foreground">{page.sectionTitle}</span></span></button>)}</div>;
}
function Empty({ text }: { text: string }) { return <p className="rounded-lg border border-dashed border-border/60 px-4 py-6 text-sm text-muted-foreground">{text}</p>; }
