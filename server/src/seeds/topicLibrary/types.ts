/**
 * The shape the Topic Library content is written in — one file per module, one track index.
 * scripts/seedTopicLibrary.ts turns it into masters; scripts/verifyTopicLibrary.ts proves it.
 *
 * QUIZ: 15 single-answer questions per topic — 5 easy, 7 medium, 3 hard — each with four options,
 * the index of the right one, and a one-to-three-sentence "why". Code goes inside the question in
 * a ```lang fence: that is what the student player draws as a code box.
 *
 * ASSIGNMENT: one per topic, the kind the subject can be marked by:
 *   web     — HTML/CSS/JS/React page, checked against a checklist (services/webAssignment/webChecks)
 *             plus the trainer's rubric. `solution` must pass every check; `starter` must not.
 *   coding  — Java or JavaScript reading stdin, printing stdout; marked by test cases on the runner.
 *             `solution` must pass every test (verified with javac --release 15 / node).
 *   sql     — a schema + data and a question; the student's query output is compared (sqlite3).
 *   project — a build the runner cannot judge (Spring, Hibernate, Servlets, Git…): clear
 *             deliverables and a rubric the trainer marks with.
 */
export type Level = 'easy' | 'medium' | 'hard';

export interface LibQuestion {
  q: string;
  options: [string, string, string, string];
  /** Index (0–3) of the correct option. */
  answer: number;
  level: Level;
  why: string;
}

export interface LibRubric { criterion: string; description: string; points: number }

export interface WebCheck {
  text: string;
  /** 'image': value is an image token like {{img:logo}} — passes when the page uses that image. */
  kind: 'element' | 'text' | 'color' | 'font' | 'responsive' | 'source' | 'image';
  selector?: string;
  value?: string;
  min?: number;
  points: number;
}

interface AssignmentBase {
  title: string;
  difficulty: 'beginner' | 'easy' | 'medium' | 'hard';
  points: number;
  /** What the student must do, in plain words. Markdown-ish text: blank lines between paragraphs. */
  description: string;
  hints?: string[];
}

export interface WebAssignment extends AssignmentBase {
  type: 'web';
  stack: 'html_css' | 'html_css_js' | 'bootstrap' | 'react';
  starter: { name: string; code: string }[];
  solution: { name: string; code: string }[];
  checks: WebCheck[];
  rubric: LibRubric[];
  /** Share of the points the checklist gives (the rest is the rubric). */
  autoWeight: number;
  /**
   * Images the student must use, shown under "Images to use" with a copy-link button. `file` is in
   * seeds/topicLibrary/assets/<track>/images/. Code and checks refer to one as {{img:key}}; the seed
   * uploads it and puts its real link there. Starters should not contain the token: students copy the
   * link from the Design tab, which is the skill being practised.
   */
  images?: { key: string; file: string; name: string; note?: string }[];
}

export interface CodingAssignment extends AssignmentBase {
  type: 'coding';
  language: 'java' | 'javascript';
  starter: string;
  solution: string;
  /** stdin → expected stdout. At least 4; the last ones usually hidden. */
  tests: { input: string; output: string; hidden?: boolean }[];
}

export interface SqlAssignment extends AssignmentBase {
  type: 'sql';
  /** CREATE TABLE + INSERT statements the query runs against. */
  setup: string;
  starter: string;
  solution: string;
  /** What sqlite3 prints for the solution (list mode, | between columns). Checked by verify. */
  output: string;
}

export interface ProjectAssignment extends AssignmentBase {
  type: 'project';
  deliverables: string[];
  rubric: LibRubric[];
}

export type LibAssignment = WebAssignment | CodingAssignment | SqlAssignment | ProjectAssignment;

export interface LibTopic {
  /** Stable, unique within the module: becomes part of the node code. */
  code: string;
  title: string;
  description?: string;
  /** TechCategory for the quiz and assignment (java, javascript, html_css, react, sql, …). */
  tech: string;
  quiz: { minutes?: number; questions: LibQuestion[] };
  assignment: LibAssignment;
}

export interface LibModule { code: string; title: string; description?: string; topics: LibTopic[] }

export interface LibTrack {
  code: string;
  title: string;
  icon: string;
  description: string;
  audience: 'lms' | 'careerpilot' | 'all';
  /** Folder under seeds/topicLibrary/assets/ with this track's designs/ and images/. */
  assets?: string;
  modules: LibModule[];
}
