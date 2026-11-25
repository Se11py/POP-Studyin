// The built-in class index. The team dashboard can hide any of these and add more (see convex/catalog.ts).
export type Course = { name: string; code: string; meta: string; href?: string };
export type Group = { label: string; courses: Course[] };

// Only the classes that already have a page link through; the rest stay plain rows
export const igcseLeft: Group[] = [
  {
    label: "Sciences",
    courses: [
      { name: "Physics", code: "0625", meta: "42 lessons · 610 questions · 58 papers · most picked", href: "/classes/igcse-physics" },
      { name: "Physics (Triple)", code: "0625", meta: "Core & Extended · 126 topics · 6 units", href: "/classes/igcse-physics-triple" },
      { name: "Chemistry", code: "0620", meta: "38 lessons · 540 questions · 58 papers", href: "/classes/igcse-chemistry" },
      { name: "Biology", code: "0610", meta: "40 lessons · 495 questions · 56 papers", href: "/classes/igcse-biology" },
    ],
  },
  {
    label: "Mathematics",
    courses: [
      { name: "Mathematics", code: "0580", meta: "Core & Extended · 125 topics · 62 papers · most picked", href: "/classes/igcse-math" },
      { name: "Mathematics A (Pearson Edexcel)", code: "4MA1", meta: "8 grade bands · 134 topics · Foundation & Higher", href: "/classes/edexcel-igcse-math" },
      { name: "Additional Maths", code: "0606", meta: "29 lessons · 410 questions · 44 papers" },
    ],
  },
];

export const igcseRight: Group[] = [
  {
    label: "Co-ordinated Sciences",
    courses: [
      { name: "Biology", code: "0654", meta: "Core & Extended · 169 topics · 19 units", href: "/classes/igcse-sci-biology" },
      { name: "Chemistry", code: "0654", meta: "Core & Extended · 55 topics · 12 units", href: "/classes/igcse-sci-chemistry" },
      { name: "Physics", code: "0654", meta: "Core & Extended · 239 topics · 6 units", href: "/classes/igcse-sci-physics" },
    ],
  },
  {
    label: "Computing",
    courses: [{ name: "Computer Science", code: "0478", meta: "33 lessons · 380 questions · 40 papers" }],
  },
  {
    label: "Business & Economics",
    courses: [
      { name: "Economics", code: "0455", meta: "27 lessons · 300 questions · 46 papers" },
      { name: "Business Studies", code: "0450", meta: "25 lessons · 280 questions · 46 papers", href: "/classes/igcse-business" },
    ],
  },
];

export const alevelLeft: Group[] = [
  {
    label: "Sciences",
    courses: [
      { name: "Physics", code: "9702", meta: "38 lessons · 540 questions · 40 papers" },
      { name: "Chemistry", code: "9701", meta: "41 lessons · 505 questions · 40 papers" },
    ],
  },
  {
    label: "Mathematics",
    courses: [{ name: "Mathematics", code: "9709", meta: "46 lessons · 760 questions · 52 papers" }],
  },
];

export const alsoAlevel: Course[] = [
  { name: "Physics", code: "9702", meta: "" },
  { name: "Chemistry", code: "9701", meta: "" },
  { name: "Mathematics", code: "9709", meta: "" },
];

export const comingNext: Course[] = [
  { name: "Biology", code: "9700", meta: "" },
  { name: "Economics", code: "9708", meta: "" },
  { name: "Computer Science", code: "9618", meta: "" },
];


/** Stable id for a row: its page link when it has one, else code and name. */
export const courseKey = (c: Course) => c.href ?? `${c.code}|${c.name}`;
