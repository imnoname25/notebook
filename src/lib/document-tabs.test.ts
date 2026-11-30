import { describe, expect, it } from "vitest";
import { closeDocumentTabs, EMPTY_TABS, mergeRestoredTabs, openDocumentTab, parseTabSession, pinDocumentTab, reorderDocumentTab, serializeTabSession, tabSessionKey } from "./document-tabs";

describe("document tabs", () => {
  it("replaces the active slot during ordinary navigation", () => {
    let state = openDocumentTab(EMPTY_TABS, "a");
    state = openDocumentTab(state, "b", "new");
    for (let i = 0; i < 20; i++) state = openDocumentTab(state, `page-${i}`);
    expect(state.tabs.map(tab => tab.pageId)).toEqual(["a", "page-19"]);
    expect(state.activePageId).toBe("page-19");
  });
  it("inserts only on explicit request and activates existing pages without changing order", () => {
    let state = openDocumentTab(EMPTY_TABS, "a");
    state = openDocumentTab(state, "b", "new");
    state = openDocumentTab(state, "c", "new", 1, 1);
    expect(state.tabs.map(tab => tab.pageId)).toEqual(["a", "c", "b"]);
    for (const intent of ["current", "new"] as const) {
      const next = openDocumentTab(state, "a", intent);
      expect(next.tabs.map(tab => tab.pageId)).toEqual(["a", "c", "b"]);
      expect(next.activePageId).toBe("a");
    }
  });
  it("pins before ordinary tabs and protects pins from bulk close", () => {
    let state = openDocumentTab(openDocumentTab(EMPTY_TABS,"a","new"),"b","new");
    state = pinDocumentTab(state,"b");
    expect(state.tabs.map(t=>t.pageId)).toEqual(["b","a"]);
    expect(state.tabs[0]?.pinned).toBe(true);
    expect(closeDocumentTabs(state,["a","b"]).tabs.map(t=>t.pageId)).toEqual(["b"]);
    expect(closeDocumentTabs(state,["a","b"],true).tabs).toEqual([]);
  });
  it("chooses the right neighbour, then the left neighbour, then none", () => {
    const state = ["a","b","c"].reduce((s,id)=>openDocumentTab(s,id,"new"),EMPTY_TABS);
    const middle = openDocumentTab(state,"b","current");
    expect(closeDocumentTabs(middle,["b"]).activePageId).toBe("c");
    expect(closeDocumentTabs(state,["c"]).activePageId).toBe("b");
    expect(closeDocumentTabs(state,["a","b","c"]).activePageId).toBeNull();
  });
  it("restores tab order, pinned state and active ID without content or titles", () => {
    let state = ["a","b","c"].reduce((s,id)=>openDocumentTab(s,id,"new"),EMPTY_TABS);
    state = pinDocumentTab(state,"b");state = reorderDocumentTab(state,"c","a");
    const raw = serializeTabSession(openDocumentTab(state,"another","new"));
    const restored = parseTabSession(raw);
    expect(restored.tabs.map(t=>t.pageId)).toEqual(["b","c","a","another"]);
    expect(restored.tabs[0]?.pinned).toBe(true);
    expect(restored.activePageId).toBe("another");
    expect(Object.keys(JSON.parse(raw).tabs[0])).toEqual(["pageId","pinned","openedAt","lastActivatedAt"]);
  });
  it("keeps pinned and ordinary reorder groups separate", () => {
    let state = openDocumentTab(openDocumentTab(EMPTY_TABS,"a","new"),"b","new");state=pinDocumentTab(state,"a");
    expect(reorderDocumentTab(state,"b","a")).toBe(state);
  });
  it.each([null,"{}","bad",'{"version":2,"tabs":[]}'])("rejects invalid sessions %s", raw => expect(parseTabSession(raw)).toEqual(EMPTY_TABS));
  it("scopes sessions by account", () => expect(tabSessionKey("first")).not.toBe(tabSessionKey("second")));
  it("migrates legacy permanent tabs and a preview stored only as the active ID", () => {
    const tab = { pageId: "first", mode: "permanent", pinned: true, openedAt: 1, lastActivatedAt: 2 };
    const restored = parseTabSession(JSON.stringify({ version: 1, tabs: [tab, tab], activePageId: "last-preview" }));
    expect(restored.tabs.map(tab => tab.pageId)).toEqual(["first", "last-preview"]);
    expect(restored.tabs[0]).not.toHaveProperty("mode");
    expect(restored.activePageId).toBe("last-preview");
  });
  it("merges background restoration without losing the user's newer selection or duplicating IDs", () => {
    const saved = openDocumentTab(openDocumentTab(EMPTY_TABS,"a","new"),"b","new");
    const current = pinDocumentTab(openDocumentTab(openDocumentTab(EMPTY_TABS,"b","new"),"c","new"),"b");
    const merged = mergeRestoredTabs(saved,current);
    expect(merged.activePageId).toBe("c");expect(merged.tabs.map(t=>t.pageId)).toEqual(["b","a","c"]);expect(merged.tabs[0]?.pinned).toBe(true);
  });
});
