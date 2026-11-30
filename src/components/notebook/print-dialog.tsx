"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Printer, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

function snapshotForPrint(slot: HTMLElement) {
  const surface = slot.querySelector(".notebook-page-surface");
  const header = surface?.querySelector(".notebook-editor-header");
  const title = header?.querySelector(".notebook-print-title");
  const editor = surface?.querySelector(".notebook-editor");
  const blocks = editor?.querySelector(".bn-container");
  if (!surface || !header || !title || !editor || !blocks) return null;

  const document = surface.cloneNode(false) as HTMLElement;
  document.classList.add("notebook-print-document");
  const heading = header.cloneNode(false) as HTMLElement;
  heading.append(title.cloneNode(true));
  const date = header.querySelector(".notebook-print-date");
  if (date) heading.append(date.cloneNode(true));
  const canvas = editor.cloneNode(false) as HTMLElement;
  canvas.append(blocks.cloneNode(true));
  const cover = surface.querySelector(".notebook-page-cover");
  if (cover) document.append(cover.cloneNode(true));
  document.append(heading, canvas);
  return document;
}

export function PrintDialog({ pageId, onClose, onError }: { pageId: string; onClose(): void; onError(error: unknown): void }) {
  const [date, setDate] = useState(false);
  const [compact, setCompact] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const printing = useRef(false);
  const selector = `.workspace-editor-slot[data-page-id="${CSS.escape(pageId)}"]`;

  useEffect(() => {
    let stopped = false;
    let frame = requestAnimationFrame(check);
    const timeout = window.setTimeout(() => {
      stopped = true;
      cancelAnimationFrame(frame);
      setError("Не удалось подготовить заметку к печати");
    }, 15_000);
    function check() {
      const slot = document.querySelector(selector);
      if (!slot?.querySelector(".notebook-print-title") || !slot.querySelector(".bn-editor")) {
        frame = requestAnimationFrame(check);
        return;
      }
      const images = [...slot.querySelectorAll<HTMLImageElement>(".notebook-editor img")];
      for (const image of images) image.loading = "eager";
      void Promise.allSettled(images.map(image => image.decode())).then(() => {
        if (stopped) return;
        clearTimeout(timeout);
        setReady(true);
      });
    }
    return () => { stopped = true;clearTimeout(timeout);cancelAnimationFrame(frame); };
  }, [selector]);

  function print() {
    const slot = document.querySelector<HTMLElement>(selector);
    if (!ready || !slot || printing.current) return;
    const snapshot = snapshotForPrint(slot);
    if (!snapshot) {
      setError("Не удалось подготовить заметку к печати");
      return;
    }
    printing.current = true;
    onClose();

    // Let Radix release its modal focus and scroll locks before Chromium snapshots the page.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.body.append(snapshot);
      const root = document.documentElement;
      slot.dataset.printSelected = "";
      root.dataset.printDate = String(date);
      root.dataset.printMargins = compact ? "compact" : "default";
      const cleanup = () => {
        snapshot.remove();
        delete slot.dataset.printSelected;
        delete root.dataset.printDate;
        delete root.dataset.printMargins;
      };
      window.addEventListener("afterprint", cleanup, { once: true });
      try {
        window.print();
      } catch {
        window.removeEventListener("afterprint", cleanup);
        cleanup();
        onError(new Error("Не удалось открыть системный диалог печати"));
      }
    }));
  }

  return (
    <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="notebook-no-print fixed inset-0 z-50 bg-black/35"/>
        <Dialog.Content aria-describedby={undefined} className="notebook-no-print fixed inset-x-0 bottom-0 z-50 rounded-t-2xl bg-card p-5 shadow-2xl sm:bottom-auto sm:left-1/2 sm:right-auto sm:top-1/2 sm:w-[420px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl">
          <div className="flex items-center gap-3">
            <Printer size={18}/>
            <Dialog.Title className="flex-1 font-semibold">Печать / PDF</Dialog.Title>
            <Dialog.Close className="flex size-10 items-center justify-center rounded-lg hover:bg-accent" aria-label="Закрыть"><X size={18}/></Dialog.Close>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">В системном диалоге выберите «Сохранить как PDF», если нужен PDF-файл.</p>
          <div className="mt-5 space-y-2">
            <Option label="Показывать дату изменения" checked={date} onChange={setDate}/>
            <Option label="Компактные поля страницы" checked={compact} onChange={setCompact}/>
          </div>
          {error && <p role="status" className="mt-3 text-sm text-destructive">{error}</p>}
          <div className="mt-6 flex justify-end">
            <Button disabled={!ready} onClick={print}><Printer size={15}/>{ready || error ? "Печать" : "Подготовка страницы…"}</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Option({ label, checked, onChange }: { label: string; checked: boolean; onChange(value: boolean): void }) {
  return <label className="flex min-h-11 items-center gap-3 rounded-lg px-2 hover:bg-muted/50">
    <input type="checkbox" className="size-4" checked={checked} onChange={event => onChange(event.target.checked)}/>
    <span className="text-sm">{label}</span>
  </label>;
}
