"use client";

import { Check, ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ACCENT_BG_CLASSES,
  ACCENT_COLORS,
  ACCENT_LABELS,
  PAGE_APPEARANCE_PRESETS,
  PAGE_BACKGROUND_OVERLAYS,
  PAGE_BACKGROUND_POSITIONS,
  PAGE_BACKGROUND_TYPES,
  PAGE_GRADIENT_LABELS,
  PAGE_GRADIENTS,
  PAGE_PATTERN_LABELS,
  PAGE_PATTERNS,
  PAGE_PRESET_LABELS,
  pagePresetAppearance,
  valueFromAllowlist,
  type AccentColor,
} from "@/lib/content-appearance";
import { t } from "@/lib/i18n/messages";
import { cn } from "@/lib/utils";
import type { PageSummary } from "./types";

function ColorPicker({
  value,
  onChange,
  label = t("appearance.color"),
}: {
  value: AccentColor;
  onChange(value: AccentColor): void;
  label?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-7 gap-2">
        {ACCENT_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            title={ACCENT_LABELS[color]}
            aria-label={ACCENT_LABELS[color]}
            aria-pressed={value === color}
            onClick={() => onChange(color)}
            className={cn(
              "flex size-10 items-center justify-center rounded-md ring-offset-2 ring-offset-card transition-transform hover:scale-105",
              ACCENT_BG_CLASSES[color],
              value === color && "ring-2 ring-primary",
            )}
          >
            {value === color && (
              <Check
                size={15}
                className={
                  color === "default" ? "text-foreground" : "text-white"
                }
              />
            )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ChoiceGrid<T extends string>({
  values,
  value,
  label,
  getLabel,
  onChange,
  previewClass,
}: {
  values: readonly T[];
  value: T | null;
  label: string;
  getLabel(value: T): string;
  onChange(value: T): void;
  previewClass?: (value: T) => string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {values.map((item) => (
          <button
            key={item}
            type="button"
            aria-label={getLabel(item)}
            aria-pressed={value === item}
            onClick={() => onChange(item)}
            className={cn(
              "min-h-12 rounded-lg border border-border/60 px-3 py-2 text-left text-sm hover:bg-accent",
              previewClass?.(item),
              value === item && "ring-2 ring-primary",
            )}
          >
            {getLabel(item)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function PageSurfaceControls({
  draft,
  persist,
  upload,
  busy,
}: {
  draft: PageSummary;
  persist(patch: Partial<PageSummary>): void;
  upload(file: File, target: "cover" | "background"): Promise<void>;
  busy: string;
}) {
  const backgroundType = valueFromAllowlist(
    draft.backgroundType,
    PAGE_BACKGROUND_TYPES,
    "default",
  );
  const backgroundColor = valueFromAllowlist(
    draft.backgroundColor,
    ACCENT_COLORS,
    "default",
  );
  const gradient = valueFromAllowlist(
    draft.backgroundGradient,
    PAGE_GRADIENTS,
    "dusk",
  );
  const pattern = valueFromAllowlist(
    draft.backgroundPattern,
    PAGE_PATTERNS,
    "plain",
  );
  const position = valueFromAllowlist(
    draft.backgroundPosition,
    PAGE_BACKGROUND_POSITIONS,
    "center",
  );
  const overlay = valueFromAllowlist(
    draft.backgroundOverlay,
    PAGE_BACKGROUND_OVERLAYS,
    "medium",
  );

  return (
    <div className="space-y-5">
      <ChoiceGrid
        values={PAGE_APPEARANCE_PRESETS}
        value={valueFromAllowlist(
          draft.appearancePreset,
          PAGE_APPEARANCE_PRESETS,
          "default",
        )}
        label={t("appearance.presets")}
        getLabel={(item) => PAGE_PRESET_LABELS[item]}
        onChange={(preset) => persist({ ...pagePresetAppearance(preset), backgroundUploadId: null })}
        previewClass={(item) => `appearance-preset-card appearance-preset-${item}`}
      />
      <ChoiceGrid
        values={PAGE_BACKGROUND_TYPES}
        value={backgroundType}
        label={t("appearance.background")}
        getLabel={(item) =>
          ({
            default: t("appearance.backgroundDefault"),
            solid: t("appearance.backgroundSolid"),
            tint: t("appearance.backgroundTint"),
            gradient: t("appearance.backgroundGradientType"),
            image: t("appearance.backgroundImageType"),
            pattern: t("appearance.backgroundPatternType"),
          })[item]
        }
        onChange={(backgroundType) =>
          void persist({ backgroundType, appearancePreset: null })
        }
      />
      {(backgroundType === "solid" ||
        backgroundType === "tint" ||
        backgroundType === "pattern") && (
        <ColorPicker
          value={backgroundColor}
          onChange={(backgroundColor) =>
            void persist({ backgroundColor, appearancePreset: null })
          }
          label={t("appearance.backgroundTone")}
        />
      )}
      {backgroundType === "gradient" && (
        <ChoiceGrid
          values={PAGE_GRADIENTS}
          value={gradient}
          label={t("appearance.gradient")}
          getLabel={(item) => PAGE_GRADIENT_LABELS[item]}
          onChange={(backgroundGradient) =>
            void persist({ backgroundGradient, appearancePreset: null })
          }
          previewClass={(item) => `appearance-gradient-${item}`}
        />
      )}
      {backgroundType === "pattern" && (
        <ChoiceGrid
          values={PAGE_PATTERNS}
          value={pattern}
          label={t("appearance.pattern")}
          getLabel={(item) => PAGE_PATTERN_LABELS[item]}
          onChange={(backgroundPattern) =>
            void persist({ backgroundPattern, appearancePreset: null })
          }
          previewClass={(item) => `appearance-pattern-${item}`}
        />
      )}
      {backgroundType === "image" && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">
            {t("appearance.backgroundImage")}
          </legend>
          {draft.backgroundUploadId && (
            <div
              className="mb-3 h-28 rounded-lg bg-cover bg-center"
              style={{
                backgroundImage: `url(/api/uploads/${draft.backgroundUploadId})`,
              }}
            />
          )}
          <UploadButton
            busy={busy === "background"}
            onFile={(file) => void upload(file, "background")}
          />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Select
              label={t("appearance.position")}
              value={position}
              values={PAGE_BACKGROUND_POSITIONS}
              labels={{
                top: t("appearance.positionTop"),
                center: t("appearance.positionCenter"),
                bottom: t("appearance.positionBottom"),
              }}
              onChange={(backgroundPosition) =>
                void persist({ backgroundPosition })
              }
            />
            <Select
              label={t("appearance.overlay")}
              value={overlay}
              values={PAGE_BACKGROUND_OVERLAYS}
              labels={{
                none: t("appearance.overlayNone"),
                light: t("appearance.overlayLight"),
                medium: t("appearance.overlayMedium"),
                strong: t("appearance.overlayStrong"),
              }}
              onChange={(backgroundOverlay) =>
                void persist({ backgroundOverlay })
              }
            />
          </div>
          {draft.backgroundUploadId && (
            <Button
              className="mt-2"
              variant="ghost"
              onClick={() =>
                void persist({
                  backgroundUploadId: null,
                  backgroundType: "default",
                })
              }
            >
              {t("appearance.removeBackground")}
            </Button>
          )}
        </fieldset>
      )}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">
          {t("appearance.cover")}
        </legend>
        {draft.coverUploadId && (
          <div
            className="mb-3 h-28 rounded-lg bg-cover bg-center"
            style={{
              backgroundImage: `url(/api/uploads/${draft.coverUploadId})`,
            }}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <UploadButton
            busy={busy === "cover"}
            onFile={(file) => void upload(file, "cover")}
          />
          {draft.coverUploadId && (
            <Button
              variant="ghost"
              onClick={() => void persist({ coverUploadId: null })}
            >
              {t("appearance.removeCover")}
            </Button>
          )}
        </div>
      </fieldset>
    </div>
  );
}

function UploadButton({
  busy,
  onFile,
}: {
  busy: boolean;
  onFile(file: File): void;
}) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent">
      {busy ? (
        <Loader2 size={15} className="animate-spin" />
      ) : (
        <ImagePlus size={15} />
      )}
      {t("appearance.addOrReplace")}
      <input
        className="hidden"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.currentTarget.value = "";
        }}
      />
    </label>
  );
}

function Select<T extends string>({
  label,
  value,
  values,
  labels,
  onChange,
}: {
  label: string;
  value: T;
  values: readonly T[];
  labels: Record<T, string>;
  onChange(value: T): void;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-2 block font-medium">{label}</span>
      <select
        className="input"
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {values.map((item) => (
          <option key={item} value={item}>
            {labels[item]}
          </option>
        ))}
      </select>
    </label>
  );
}
