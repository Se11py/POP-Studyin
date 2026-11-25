export type Resource = {
  name: string;
  url: string;
  /** What it is and what it's good for, in one sentence. */
  blurb: string;
  subjects: string[];
};

export const resourceSubjects = ["All", "Mathematics", "Physics", "Chemistry", "Biology", "Exam boards"] as const;

/** Other people's sites. Descriptions stay factual; no prices, since those change. */
export const resources: Resource[] = [
  { name: "Physics & Maths Tutor", url: "https://www.physicsandmathstutor.com", blurb: "Past papers, mark schemes and topic questions for maths and the sciences, sorted by topic.", subjects: ["Mathematics", "Physics", "Chemistry", "Biology"] },
  { name: "Save My Exams", url: "https://www.savemyexams.com", blurb: "Revision notes and topic questions written for each exam board and syllabus code.", subjects: ["Mathematics", "Physics", "Chemistry", "Biology"] },
  { name: "Corbettmaths", url: "https://corbettmaths.com", blurb: "Short maths videos and practice questions with answers, topic by topic.", subjects: ["Mathematics"] },
  { name: "Dr Frost Maths", url: "https://www.drfrost.org", blurb: "Maths lessons, worksheets and practice from GCSE through A-Level.", subjects: ["Mathematics"] },
  { name: "ExamSolutions", url: "https://www.examsolutions.net", blurb: "Video walkthroughs of maths exam questions, including past-paper solutions.", subjects: ["Mathematics"] },
  { name: "Isaac Physics", url: "https://isaacphysics.org", blurb: "Physics problems that build from basics to university-style questions, with hints.", subjects: ["Physics", "Mathematics"] },
  { name: "The Physics Classroom", url: "https://www.physicsclassroom.com", blurb: "Plain-language physics tutorials and interactives for building understanding of a topic.", subjects: ["Physics"] },
  { name: "Chemguide", url: "https://www.chemguide.co.uk", blurb: "Detailed chemistry explanations that go beyond the syllabus when you need the reason why.", subjects: ["Chemistry"] },
  { name: "Seneca Learning", url: "https://senecalearning.com", blurb: "Bite-sized lessons with questions after each one, across the sciences and maths.", subjects: ["Biology", "Chemistry", "Physics", "Mathematics"] },
  { name: "BBC Bitesize", url: "https://www.bbc.co.uk/bitesize", blurb: "Short revision guides and quizzes. Written for GCSE, so it overlaps with IGCSE but check against your syllabus.", subjects: ["Mathematics", "Physics", "Chemistry", "Biology"] },
  { name: "Khan Academy", url: "https://www.khanacademy.org", blurb: "Video lessons and exercises for the underlying maths and science ideas.", subjects: ["Mathematics", "Physics", "Chemistry", "Biology"] },
  { name: "Cambridge International", url: "https://www.cambridgeinternational.org", blurb: "The official source for Cambridge IGCSE and A-Level syllabuses, specimen papers and exam dates.", subjects: ["Exam boards"] },
  { name: "Pearson Edexcel qualifications", url: "https://qualifications.pearson.com", blurb: "The official source for Edexcel International GCSE and A-Level specifications, past papers and mark schemes.", subjects: ["Exam boards"] },
];
