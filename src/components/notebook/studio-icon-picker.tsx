"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { STUDIO_EMOJI, STUDIO_ICONS, studioIconSchema } from "@/lib/visual-appearance";
import { StudioIcon } from "./studio-visual";

const entries = [
  ...Object.entries(STUDIO_ICONS).map(([id, [category, name, aliases]]) => ({ id: `lucide:${id}`, category, name, aliases })),
  ...Object.entries(STUDIO_EMOJI).map(([id, aliases]) => ({ id, category: "Emoji", name: id, aliases })),
];
const fold = (value: string) => value.toLocaleLowerCase("ru").replace(/ё/g, "е");
const categories = ["Все", "Недавние", "Избранные", ...new Set(entries.map(({ category }) => category))];

export function StudioIconPicker({ value, onChange, recent, favorites, onRecents, onFavorites }: {
  value?: string | null;
  onChange(value: string | null | undefined): void;
  recent: string[];
  favorites: string[];
  onRecents(value: string[]): void;
  onFavorites(value: string[]): void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Все");
  const [emoji, setEmoji] = useState("");
  function choose(id: string) {
    const next = [id, ...recent.filter((item) => item !== id)].slice(0, 16);
    onRecents(next);
    onChange(id);
  }
  const visible = (category === "Недавние" || category === "Избранные"
    ? (category === "Недавние" ? recent : favorites).flatMap((id) => studioIconSchema.safeParse(id).success
      ? [entries.find((item) => item.id === id) ?? { id, category: "Emoji", name: id, aliases: "" }] : [])
    : entries.filter((item) => category === "Все" || category === item.category)
  ).filter(({ name, aliases }) => fold(query).trim().split(/\s+/).every((word) => fold(`${name} ${aliases}`).includes(word)));
  const validEmoji = !emoji.startsWith("lucide:") && studioIconSchema.safeParse(emoji).success;

  return <fieldset className="space-y-2">
    <legend className="mb-2 font-medium">Иконка</legend>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,40%)] gap-2">
      <input className="input" type="search" aria-label="Поиск иконок" placeholder="Поиск по названию" value={query} onChange={(event) => { setQuery(event.target.value); setCategory("Все"); }} />
      <select className="input" aria-label="Категория иконок" value={category} onChange={(event) => setCategory(event.target.value)}>
        {categories.map((item) => <option key={item}>{item}</option>)}
      </select>
    </div>
    <div className="grid max-h-40 grid-cols-6 gap-1 overflow-y-auto p-1" role="group" aria-label="Результаты поиска иконок" onKeyDown={(event) => {
      const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 }[event.key];
      if (!offset) return;
      const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
      const index = buttons.findIndex((button) => button === event.target);
      if (index < 0 || !buttons[index + offset]) return;
      event.preventDefault();
      buttons[index + offset].focus();
    }}>
      {visible.map(({ id, name, aliases }) => <button key={id} type="button" className="grid h-10 place-items-center rounded-md bg-muted/40 hover:bg-accent aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-primary" aria-label={`${name} ${aliases.split(" ")[0]}`} title={`${name} · ${aliases}`} aria-pressed={value === id} onClick={() => choose(id)}><StudioIcon value={id} /></button>)}
      {!visible.length && <span className="col-span-6 px-2 py-3 text-muted-foreground">Иконки не найдены</span>}
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="studio-button" onClick={() => onChange(null)}>Стандартная</button>
      <button type="button" className="studio-button" onClick={() => onChange(undefined)}>Убрать переопределение</button>
      <button type="button" className="studio-button" aria-label="Избранная иконка" aria-pressed={Boolean(value && favorites.includes(value))} disabled={!value} onClick={() => {
        if (!value) return;
        const next = favorites.includes(value) ? favorites.filter((item) => item !== value) : [value, ...favorites].slice(0, 40);
        onFavorites(next);
      }}><Star size={15} fill={value && favorites.includes(value) ? "currentColor" : "none"} /></button>
    </div>
    <div className="flex gap-2">
      <input className="input" aria-label="Свой Emoji" placeholder="Свой Emoji" value={emoji} maxLength={64} onChange={(event) => setEmoji(event.target.value.trim())} />
      <button type="button" className="studio-button" disabled={!validEmoji} onClick={() => { choose(emoji); setEmoji(""); }}>Применить</button>
    </div>
  </fieldset>;
}
