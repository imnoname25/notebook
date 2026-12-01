import { z } from "zod";
import { studioColorSchema, studioIconSchema } from "./visual-appearance";
import { THEMES, THEME_REGISTRY } from "./themes";

export const UI_FONTS = ["theme", "inter", "geist", "ibm-plex-sans", "manrope", "source-sans-3"] as const;
export const EDITOR_FONTS = ["theme", "inter", "literata", "ibm-plex-sans", "source-sans-3", "jetbrains-mono"] as const;
export const FONT_LABELS: Record<string, string> = {
  theme: "По умолчанию темы", inter: "Inter", geist: "Geist", "ibm-plex-sans": "IBM Plex Sans",
  manrope: "Manrope", "source-sans-3": "Source Sans 3", literata: "Literata", "jetbrains-mono": "JetBrains Mono",
};
const fields = {
  studioRecentIcons: z.array(studioIconSchema).max(16),
  studioFavoriteIcons: z.array(studioIconSchema).max(40),
  studioRecentColors: z.array(studioColorSchema).max(7),
  formattingToolbarMode: z.enum(["compact", "full"]),
  theme: z.enum(THEMES),
  uiFont: z.enum(UI_FONTS),
  editorFont: z.enum(EDITOR_FONTS),
  editorSize: z.number().int().min(12).max(28),
  lineHeight: z.enum(["compact", "normal", "relaxed"]),
};
export const appearanceSchema = z.object({
  formattingToolbarMode: fields.formattingToolbarMode.default("full"),
  theme: fields.theme.default("system"),
  uiFont: fields.uiFont.default("theme"),
  editorFont: fields.editorFont.default("theme"),
  editorSize: fields.editorSize.default(15),
  lineHeight: fields.lineHeight.default("normal"),
}).strict();
// PATCH fields deliberately have no defaults: an omitted field must stay omitted.
export const appearancePatchSchema = z.object(fields).partial().strict();
export type AppearancePreferences = z.infer<typeof appearanceSchema>;
export const DEFAULT_APPEARANCE = appearanceSchema.parse({});
export const THEME_FONTS: Record<string, { ui: string; editor: string }> = Object.fromEntries(
  THEMES.flatMap(theme => {
    const fonts = THEME_REGISTRY[theme].fonts;
    return fonts ? [[theme, { ui: fonts.ui, editor: fonts.editor }]] : [];
  }),
);

export function normalizeAppearance(input: unknown): AppearancePreferences {
  const value = input && typeof input === "object" ? input as Record<string, unknown> : {};
  return {
    formattingToolbarMode: appearanceSchema.shape.formattingToolbarMode.safeParse(value.formattingToolbarMode).data ?? DEFAULT_APPEARANCE.formattingToolbarMode,
    theme: appearanceSchema.shape.theme.safeParse(value.theme).data ?? DEFAULT_APPEARANCE.theme,
    uiFont: appearanceSchema.shape.uiFont.safeParse(value.uiFont).data ?? DEFAULT_APPEARANCE.uiFont,
    editorFont: appearanceSchema.shape.editorFont.safeParse(value.editorFont).data ?? DEFAULT_APPEARANCE.editorFont,
    editorSize: appearanceSchema.shape.editorSize.safeParse(value.editorSize).data ?? DEFAULT_APPEARANCE.editorSize,
    lineHeight: appearanceSchema.shape.lineHeight.safeParse(value.lineHeight).data ?? DEFAULT_APPEARANCE.lineHeight,
  };
}


export const studioLibrarySchema = z.object({
  studioRecentIcons: fields.studioRecentIcons.optional(),
  studioFavoriteIcons: fields.studioFavoriteIcons.optional(),
  studioRecentColors: fields.studioRecentColors.optional(),
});
