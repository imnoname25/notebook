ALTER TABLE "Notebook" ADD COLUMN "visualAppearance" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Section" ADD COLUMN "visualAppearance" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Page" ADD COLUMN "visualAppearance" JSONB NOT NULL DEFAULT '{}';
