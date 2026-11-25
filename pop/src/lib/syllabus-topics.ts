import { INITIAL_DOCUMENTS } from "@/app/editor/data";

export interface SyllabusTopic {
  id: string; // e.g. "IGCSE Physics (0625)::P1"
  subject: string;
  code: string; // e.g. "P1"
  name: string; // e.g. "Motion, forces and energy"
}

const TITLE = /^\[(?:Core|Extended)\]\s+([A-Z]+\d+)\.\s+(.+)$/;

/** Every topic POP has a note for, one entry per subject + topic (Core and Extended collapse into one). */
export const SYLLABUS_TOPICS: SyllabusTopic[] = (() => {
  const seen = new Map<string, SyllabusTopic>();
  for (const d of INITIAL_DOCUMENTS) {
    const m = TITLE.exec(d.title);
    if (!m) continue;
    const id = `${d.subject}::${m[1]}`;
    if (!seen.has(id)) seen.set(id, { id, subject: d.subject, code: m[1], name: m[2].trim() });
  }
  return [...seen.values()];
})();
