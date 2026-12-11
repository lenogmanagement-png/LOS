/** Every sentence a learner reads exists in both languages. */
export type Lang = "en" | "ms";
export type Text = { en: string; ms: string };

/** Groups in the lesson picker, in this order. */
export const LESSON_GROUPS = ["basics", "systems", "sharing", "account", "managing"] as const;
export type LessonGroup = (typeof LESSON_GROUPS)[number];

/** A request the sandbox received, handed to the step that is waiting for it. */
export interface SandboxRequest {
  method: string;
  /** Path without the query string, e.g. "/api/manage/notices/900001". */
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown> | null;
}

/** Memory a lesson keeps between its own steps (e.g. the id of the announcement the learner created). */
export type LessonMemory = Record<string, unknown>;

export type StepCheck =
  /** Reading only: the learner presses Next. */
  | { kind: "next" }
  /** Passes once the current page matches. */
  | { kind: "route"; path: RegExp }
  /** Passes once the predicate holds; polled while the step is open. */
  | { kind: "dom"; test: (memory: LessonMemory) => boolean }
  /**
   * A question on the card, answered by reading the screen. A wrong pick
   * counts as an attempt, like a wrong save, and shows `why` if given.
   */
  | { kind: "choice"; options: Text[]; correct: number; why?: Text }
  /**
   * Passes when the screen sends a matching request to the (fake) server.
   * `validate` returns the mistakes it found; an empty list passes. A failed
   * check is answered with an error, so the screen behaves exactly as it does
   * when the real server refuses a save, and counts as one wrong attempt.
   */
  | {
      kind: "request";
      method: string;
      path: RegExp;
      /** Judge only the matching requests for which this is true (default: all). */
      when?: (req: SandboxRequest, memory: LessonMemory) => boolean;
      validate?: (req: SandboxRequest, memory: LessonMemory) => Text[];
      /** Runs after the fake server answered, to remember ids for later steps. */
      onPass?: (req: SandboxRequest, response: unknown, memory: LessonMemory) => void;
    };

/**
 * The control a step points at: a CSS selector, or the smallest element
 * matching `selector` whose text includes `text` (for buttons that carry no
 * stable id). With `then`, the first element inside that match matching
 * `then`. A list holds alternatives; the first one on screen wins.
 */
export type TargetObject = { selector: string; text: string; then?: string };
export type TargetSpec = string | TargetObject | (string | TargetObject)[];

export interface LessonStep {
  id: string;
  title: Text;
  body: Text;
  check: StepCheck;
  /** The control to highlight. */
  target?: TargetSpec | ((memory: LessonMemory) => TargetSpec);
  /** Where the step happens, so the card can offer "Take me there". */
  page?: string | ((memory: LessonMemory) => string);
  hint?: Text;
  /** Shown after three wrong attempts. */
  answer?: Text;
}

export interface Lesson {
  id: string;
  group: LessonGroup;
  title: Text;
  summary: Text;
  minutes: number;
  /** Page the lesson opens on. */
  startPath: string;
  steps: LessonStep[];
}
