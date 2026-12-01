export type Section = {
  visualAppearance?: unknown;
  id: string;
  notebookId: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  color: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};
export type Notebook = {
  visualAppearance?: unknown;
  id: string;
  title: string;
  icon: string;
  color: string;
  coverType: "none" | "solid" | "gradient" | "image";
  coverValue: string | null;
  coverUploadId: string | null;
  sortOrder: number;
  sections: Section[];
};
export type PageSummary = {
  visualAppearance?: unknown;
  id: string;
  sectionId: string;
  title: string;
  icon: string | null;
  color: string;
  coverUploadId: string | null;
  backgroundType: PageBackgroundType;
  backgroundColor: string;
  backgroundGradient: PageGradient | null;
  backgroundPattern: PagePattern;
  backgroundUploadId: string | null;
  backgroundPosition: PageBackgroundPosition;
  backgroundOverlay: PageBackgroundOverlay;
  appearancePreset: PageAppearancePreset | null;
  previewText?: string;
  sortOrder: number;
  isFavorite: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
  tags?: Array<{ name: string; normalized: string }>;
};
export type PageDocument = PageSummary & { content: unknown[] };
export type EditorSaveController = {
  pageId: string;
  focus?(): void;
  flush(manual?: boolean): Promise<void>;
  isDirty(): boolean;
  scrollToBlock(blockId: string): void;
  insertLiveWidget(): void;
  getDraft?(): import("@/lib/document-state").DocumentState & { baseRevision: number };
  recoverBlock?(request: import("@/lib/block-recovery").BlockRecovery): Promise<void>;
  exclusive?(operation: () => Promise<void>): Promise<void>;
};
import type {
  PageAppearancePreset,
  PageBackgroundOverlay,
  PageBackgroundPosition,
  PageBackgroundType,
  PageGradient,
  PagePattern,
} from "@/lib/content-appearance";
