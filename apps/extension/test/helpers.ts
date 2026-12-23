import { readFileSync } from "node:fs";
import { Window } from "happy-dom";
import type { StorageArea } from "../src/csfd/store.js";
import type { DetectedTitle } from "../src/types.js";

export function documentOf(html: string): Document {
  const window = new Window();
  return new window.DOMParser().parseFromString(html, "text/html") as unknown as Document;
}

export const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}.html`, import.meta.url), "utf8");

export function memoryArea(): StorageArea & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  return {
    data,
    async get(keys) { return Object.fromEntries((keys ?? Object.keys(data)).filter((key) => key in data).map((key) => [key, structuredClone(data[key])])); },
    async set(items) { Object.assign(data, structuredClone(items)); },
    async remove(keys) { for (const key of keys) delete data[key]; },
  };
}

export const detected = (title: string, extra: Partial<DetectedTitle> = {}): DetectedTitle => ({
  requestId: crypto.randomUUID(), provider: "netflix", title, kind: "movie", locale: "cs-CZ", pageRole: "related", ...extra,
});
export const opened = (title: string, extra: Partial<DetectedTitle> = {}) => detected(title, { pageRole: "primary", titlePage: true, kindKnown: true, ...extra });
