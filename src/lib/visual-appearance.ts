import { z } from "zod";
import { ACCENT_COLORS, PAGE_GRADIENTS } from "./content-appearance";

export const STUDIO_ICONS = {
  code: ["IT", "Code", "Код разработка программирование development programming"],
  terminal: ["IT", "Terminal", "Терминал консоль shell command"],
  database: ["Инфраструктура", "Database", "База данных storage sql postgres"],
  server: ["Инфраструктура", "Server", "Сервер хостинг hosting infrastructure"],
  network: ["Инфраструктура", "Network", "Сеть маршрутизация router lan"],
  briefcase: ["Работа", "Briefcase", "Работа портфель office job work"],
  calendar: ["Работа", "Calendar", "Календарь встречи schedule meetings"],
  layers: ["Проекты", "Layers", "Проекты слои product projects"],
  rocket: ["Проекты", "Rocket", "Ракета запуск launch"],
  file: ["Документы", "FileText", "Файл документы notes documents"],
  folder: ["Документы", "Folder", "Папка архив directory archive"],
  wallet: ["Финансы", "Wallet", "Кошелёк деньги бюджет budget money"],
  chart: ["Финансы", "ChartNoAxesColumn", "График статистика отчёт report analytics"],
  shield: ["Безопасность", "Shield", "Щит защита security protection"],
  key: ["Безопасность", "KeyRound", "Ключ пароль password access"],
  heart: ["Личное", "Heart", "Сердце личное personal health"],
  star: ["Личное", "Star", "Звезда любимое favorite"],
  house: ["Дом", "House", "Дом семья home family"],
  wrench: ["Дом", "Wrench", "Ремонт инструменты tools repair"],
  plane: ["Путешествия", "Plane", "Самолёт поездки travel flight"],
  map: ["Путешествия", "Map", "Карта маршруты trip directions"],
  car: ["Транспорт", "Car", "Автомобиль машина авто transport"],
  train: ["Транспорт", "TrainFront", "Поезд метро rail subway"],
  camera: ["Фотография", "Camera", "Фото камера photography"],
  image: ["Фотография", "Image", "Картинка изображение photo gallery"],
  gamepad: ["Игры", "Gamepad2", "Игры геймпад gaming controller"],
  dice: ["Игры", "Dices", "Кости настольные игры boardgame"],
  book: ["Образование", "BookOpen", "Книга чтение учеба study reading"],
  graduation: ["Образование", "GraduationCap", "Учёба школа университет school learning"],
  lightbulb: ["Идеи", "Lightbulb", "Идея лампа ideas inspiration"],
  coffee: ["Личное", "Coffee", "Кофе перерыв break"],
} as const;

export const STUDIO_EMOJI = {
  "💻": "Ноутбук компьютер laptop computer IT",
  "📌": "Булавка важно pin important",
  "🌿": "Лист природа растение leaf nature plant",
  "🏠": "Дом семья home house",
  "🚀": "Ракета запуск rocket launch",
  "📚": "Книги учеба books study",
  "📷": "Фото камера photo camera",
  "🔒": "Замок защита lock security",
  "🎮": "Игры геймпад games controller",
  "☕": "Кофе coffee",
  "✈️": "Самолёт путешествие plane travel",
  "⭐": "Звезда избранное star favorite",
} as const;

export const accentModes = ["none", "icon", "stripe", "text", "tint"] as const;
export const studioColorSchema = z.union([z.enum(ACCENT_COLORS), z.string().regex(/^#[0-9a-f]{6}$/i)]);
const emojiGraphemes = /^(?:(?:\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3)$/u;
export const studioIconSchema = z.string().max(64).refine((value) =>
  (value.startsWith("lucide:") && Object.hasOwn(STUDIO_ICONS, value.slice(7))) ||
  emojiGraphemes.test(value),
);
export const visualAppearanceSchema = z.object({
  icon: studioIconSchema.nullable().optional(),
  iconColor: studioColorSchema.optional(),
  accent: studioColorSchema.optional(),
  mode: z.enum(accentModes).optional(),
  inherit: z.boolean().optional(),
}).strict();
export const pageVisualAppearanceSchema = visualAppearanceSchema.extend({
  cover: z.enum(PAGE_GRADIENTS).optional(),
  width: z.enum(["narrow", "normal", "wide"]).optional(),
  family: z.enum(["sans", "serif", "mono"]).optional(),
  size: z.number().int().min(13).max(24).optional(),
  leading: z.number().min(1.3).max(2).optional(),
}).strict();

export type VisualAppearance = z.infer<typeof visualAppearanceSchema>;
export type PageVisualAppearance = z.infer<typeof pageVisualAppearanceSchema>;

export function readVisualAppearance(value: unknown): PageVisualAppearance {
  const result = pageVisualAppearanceSchema.safeParse(value);
  return result.success ? result.data : {};
}

export function inheritedVisualAppearance(
  value: VisualAppearance,
  parent: VisualAppearance,
): VisualAppearance {
  if (!value.inherit) return value;
  const { icon, iconColor, accent, mode } = parent;
  return { icon, iconColor, accent, mode, ...value };
}


type VisualNode = { id: string; parentId: string | null; visualAppearance?: unknown };

export function resolveSectionVisual(
  section: VisualNode,
  sections: readonly VisualNode[],
  notebookVisual: VisualAppearance,
): VisualAppearance {
  const own = readVisualAppearance(section.visualAppearance);
  if (!own.inherit) return own;

  const seen = new Set([section.id]);
  const chain = [own];
  let parentId = section.parentId;
  while (parentId && !seen.has(parentId)) {
    const parent = sections.find((item) => item.id === parentId);
    if (!parent) break;
    seen.add(parentId);
    const visual = readVisualAppearance(parent.visualAppearance);
    chain.push(visual);
    if (!visual.inherit) break;
    parentId = parent.parentId;
  }

  return chain.reverse().reduce<VisualAppearance>(
    (parent, child) => inheritedVisualAppearance(child, parent),
    notebookVisual,
  );
}
