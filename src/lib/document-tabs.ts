import { z } from "zod";

export const tabSchema = z.object({
  pageId: z.string().min(1).max(200), pinned: z.boolean(),
  openedAt: z.number().finite().nonnegative(), lastActivatedAt: z.number().finite().nonnegative(),
});
export type DocumentTab = z.infer<typeof tabSchema>;
export type TabOpenIntent = "current" | "new";
export type TabState = { tabs: DocumentTab[]; activePageId: string | null };
export const EMPTY_TABS: TabState = { tabs: [], activePageId: null };
const sessionSchema = z.object({ version: z.union([z.literal(1), z.literal(2)]), tabs: z.array(tabSchema).max(100), activePageId: z.string().max(200).nullable() });
export const tabSessionKey = (userId: string) => `notebook:document-tabs:v1:${encodeURIComponent(userId)}`;
function ordered(tabs: DocumentTab[]) { return [...tabs.filter(t => t.pinned), ...tabs.filter(t => !t.pinned)]; }
export function openDocumentTab(state: TabState, pageId: string, intent: TabOpenIntent = "current", now = Date.now(), insertion?: number): TabState {
  now = Math.max(now, ...state.tabs.map(tab => tab.lastActivatedAt + 1));
  const existing = state.tabs.find(tab => tab.pageId === pageId);
  const tabs = [...state.tabs];
  if (existing) {
    tabs[tabs.indexOf(existing)] = { ...existing, lastActivatedAt: now };
  } else {
    const active = tabs.findIndex(tab => tab.pageId === state.activePageId);
    const replace = intent === "current" && tabs.length > 0;
    const index = replace ? Math.max(active, 0) : Math.max(tabs.filter(tab => tab.pinned).length, insertion ?? tabs.length);
    tabs.splice(index, replace ? 1 : 0, { pageId, pinned: replace && Boolean(tabs[index]?.pinned), openedAt: now, lastActivatedAt: now });
  }
  return { tabs, activePageId: pageId };
}
export function addsDocumentTab(state: TabState, pageId: string, intent: TabOpenIntent) {
  return !state.tabs.some(tab => tab.pageId === pageId) && (intent === "new" || !state.tabs.length);
}
export function pinDocumentTab(state: TabState, pageId: string): TabState {
  return { ...state, tabs: ordered(state.tabs.map(t => t.pageId === pageId ? { ...t, pinned: !t.pinned } : t)) };
}
export function closeDocumentTabs(state: TabState, ids: string[], explicit = false): TabState {
  const removed = new Set(ids);
  const tabs = state.tabs.filter(t => !removed.has(t.pageId) || (t.pinned && !explicit));
  if (tabs.some(t => t.pageId === state.activePageId)) return { ...state, tabs };
  const oldIndex = state.tabs.findIndex(t => t.pageId === state.activePageId);
  return { tabs, activePageId: tabs[Math.min(Math.max(oldIndex, 0), tabs.length - 1)]?.pageId ?? null };
}
export function reorderDocumentTab(state: TabState, pageId: string, targetId: string): TabState {
  const tabs = [...state.tabs];const from = tabs.findIndex(t => t.pageId === pageId);const to = tabs.findIndex(t => t.pageId === targetId);
  if (from < 0 || to < 0 || tabs[from]!.pinned !== tabs[to]!.pinned) return state;
  const [tab] = tabs.splice(from, 1);tabs.splice(to, 0, tab!);return { ...state, tabs };
}
export function serializeTabSession(state: TabState) {
  return JSON.stringify({ version: 2, ...state });
}
export function parseTabSession(raw: string | null): TabState {
  try {
    const data = sessionSchema.parse(JSON.parse(raw ?? "null"));const seen = new Set<string>();
    const tabs = ordered(data.tabs.filter(t => !seen.has(t.pageId) && Boolean(seen.add(t.pageId))));
    // Legacy storage saved the active preview only as an ID.
    if (data.version === 1 && data.activePageId && !seen.has(data.activePageId) && tabs.length < 100) {
      tabs.push({ pageId: data.activePageId, pinned: false, openedAt: 0, lastActivatedAt: 0 });
    }
    return { tabs, activePageId: tabs.find(tab => tab.pageId === data.activePageId)?.pageId ?? tabs[0]?.pageId ?? null };
  } catch { return EMPTY_TABS; }
}
export function mergeRestoredTabs(saved: TabState, current: TabState): TabState {
  const ids = new Set(current.tabs.map(t => t.pageId));
  const restored = saved.tabs.filter(t => !ids.has(t.pageId)).slice(0, Math.max(0, 100-current.tabs.length));
  return { tabs: ordered([...restored, ...current.tabs]), activePageId: current.activePageId };
}
