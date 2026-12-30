import {
  Fragment,
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { clearTutorialCookie, setTutorialActive, setTutorialCookie } from "./mode";
import type { SandboxContext, SandboxResponse } from "./sandbox-kit";
import { UI, readLang, storeLang, tr } from "./i18n";
import { fetchTutorialProgress, markLessonComplete, type LessonProgress } from "./progress-api";
import type { Lang, Lesson, LessonMemory, SandboxRequest, Text } from "./types";
import { TutorialWelcome } from "./tutorial-launcher";

// Lessons, dummy data and the step card load only when a lesson starts.
type Engine = typeof import("./engine");
let engine: Engine | null = null;
const loadEngine = async (): Promise<Engine> => (engine ??= await import("./engine"));
const TutorialOverlay = lazy(() => import("./tutorial-overlay").then(m => ({ default: m.TutorialOverlay })));

const RUN_KEY = "lenog.tutorial.run";
export const WRONG_ATTEMPTS_BEFORE_ANSWER = 3;

// A tab that is not running a lesson must never carry the tutorial cookie, or
// the server would refuse its real saves. It can be left behind when a lesson
// tab is closed abruptly, so clear it whenever the app starts without a
// lesson to resume.
try {
  if (!sessionStorage.getItem(RUN_KEY)) clearTutorialCookie();
} catch {
  clearTutorialCookie();
}

/** Signed-in portal pages: the only places the first sign-in card may appear (never sign-in or SSO hand-off). */
const PORTAL_PAGES = /^\/(app|calendar|message|general-info|hr|all-systems|account(\/.*)?|manage\/announcements)\/?$/;

export interface RunState {
  lesson: Lesson;
  index: number;
  attempts: number;
  errors: Text[];
  hintShown: boolean;
  /** Briefly true after a step passes, so the card can say "Correct". */
  justPassed: boolean;
  finished: boolean;
  restored: boolean;
}

/** The signed-in person as the real server knows them. Read once, before any lesson starts. */
export interface RealAccount {
  id: string;
  email: string;
  fullName: string;
}

interface TutorialContextValue {
  active: boolean;
  run: RunState | null;
  lang: Lang;
  setLang: (lang: Lang) => void;
  progress: LessonProgress[];
  account: RealAccount | null;
  pickerOpen: boolean;
  setPickerOpen: (open: boolean) => void;
  start: (lessonId: string) => void;
  exit: () => void;
  next: () => void;
  /** Answers a "choice" step with the option at `index`. */
  choose: (index: number) => void;
  showHint: () => void;
  memory: LessonMemory;
}

const TutorialContext = createContext<TutorialContextValue | null>(null);

export function useTutorial(): TutorialContextValue {
  const ctx = useContext(TutorialContext);
  if (!ctx) throw new Error("useTutorial must be used within TutorialProvider");
  return ctx;
}

/** Same as `useTutorial`, but null outside the provider (screens rendered alone in tests). */
export function useOptionalTutorial(): TutorialContextValue | null {
  return useContext(TutorialContext);
}

async function fetchRealAccount(): Promise<RealAccount | null> {
  const res = await fetch("/api/me", { credentials: "include", cache: "no-store" });
  if (!res.ok) return null;
  const body = (await res.json()) as Partial<RealAccount>;
  return body.id && body.email ? { id: body.id, email: body.email, fullName: body.fullName || body.email } : null;
}

export function TutorialProvider({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const qc = useQueryClient();
  const [location, navigate] = useLocation();
  const [account, setAccount] = useState<RealAccount | null>(null);
  const [run, setRun] = useState<RunState | null>(null);
  const [lang, setLangState] = useState<Lang>(readLang);
  const [progress, setProgress] = useState<LessonProgress[]>([]);
  const [progressLoaded, setProgressLoaded] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Bumped on every start and exit. The app below is keyed on it, so every
  // screen remounts and fetches again: from the fake server when a lesson
  // starts, from the real one when it ends. Nothing from one side can linger
  // on screen in the other.
  const [epoch, setEpoch] = useState(0);
  const memoryRef = useRef<LessonMemory>({});
  const runRef = useRef<RunState | null>(null);
  runRef.current = run;
  const locationRef = useRef(location);
  locationRef.current = location;
  // The request a step's check accepted, waiting for the fake server's answer.
  const pendingPass = useRef<SandboxRequest | null>(null);

  const setLang = useCallback((next: Lang) => {
    storeLang(next);
    setLangState(next);
  }, []);

  const refreshProgress = useCallback(async () => {
    try {
      setProgress(await fetchTutorialProgress());
    } catch {
      // Progress is a nicety; the tutorial works without it.
    } finally {
      setProgressLoaded(true);
    }
  }, []);

  // Who is signed in, read from the real server before any lesson can start.
  useEffect(() => {
    if (!isSignedIn) {
      setAccount(null);
      setProgress([]);
      setProgressLoaded(false);
      return;
    }
    let cancelled = false;
    void fetchRealAccount()
      .then(found => {
        if (cancelled) return;
        setAccount(found);
        if (found) void refreshProgress();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isSignedIn, userId, refreshProgress]);

  const advance = useCallback(() => {
    const current = runRef.current;
    if (!current || current.finished) return;
    const last = current.index >= current.lesson.steps.length - 1;
    if (last) {
      setRun({ ...current, finished: true, errors: [], justPassed: false });
      void markLessonComplete(current.lesson.id)
        .then(() => refreshProgress())
        .catch(() => {});
      return;
    }
    setRun({
      ...current,
      index: current.index + 1,
      attempts: 0,
      errors: [],
      hintShown: false,
      justPassed: true,
      restored: false,
    });
  }, [refreshProgress]);

  // Clear the "Correct" flash shortly after a step passes.
  useEffect(() => {
    if (!run?.justPassed) return;
    const timer = setTimeout(() => setRun(r => (r ? { ...r, justPassed: false } : r)), 1400);
    return () => clearTimeout(timer);
  }, [run?.justPassed, run?.index]);

  const sandboxBefore = useCallback((req: SandboxRequest): SandboxResponse | null => {
    const current = runRef.current;
    if (!current || current.finished) return null;
    const check = current.lesson.steps[current.index].check;
    if (check.kind !== "request") return null;
    if (check.method !== req.method || !check.path.test(req.path)) return null;
    // Only the requests the step is about are judged; the rest go through unremarked.
    if (check.when && !check.when(req, memoryRef.current)) return null;
    const errors = check.validate?.(req, memoryRef.current) ?? [];
    if (errors.length > 0) {
      setRun({ ...current, attempts: current.attempts + 1, errors, justPassed: false });
      return { status: 422, body: { error: `Tutorial check: ${errors.map(e => tr(e, readLang())).join(" ")}` } };
    }
    pendingPass.current = req;
    return null;
  }, []);

  const sandboxAfter = useCallback(
    (req: SandboxRequest, res: SandboxResponse) => {
      if (pendingPass.current !== req) return;
      pendingPass.current = null;
      const current = runRef.current;
      if (!current || res.status >= 400) return;
      const check = current.lesson.steps[current.index].check;
      if (check.kind === "request") check.onPass?.(req, res.body, memoryRef.current);
      advance();
    },
    [advance],
  );

  const stopSandbox = useCallback(() => {
    engine?.uninstallSandbox();
    setTutorialActive(false);
    clearTutorialCookie();
    try {
      sessionStorage.removeItem(RUN_KEY);
    } catch {
      // ignore
    }
  }, []);

  const start = useCallback(
    async (lessonId: string, restored = false) => {
      if (!account) return;
      const loaded = await loadEngine();
      const lesson = loaded.findLesson(lessonId);
      if (!lesson) return;
      const ctx: SandboxContext = { user: account };
      // Fresh dummy data for every lesson: install replaces the fake server.
      loaded.installSandbox(ctx, { before: sandboxBefore, after: sandboxAfter });
      setTutorialActive(true);
      setTutorialCookie();
      try {
        sessionStorage.setItem(RUN_KEY, JSON.stringify({ lessonId }));
      } catch {
        // ignore
      }
      memoryRef.current = {};
      pendingPass.current = null;
      // Drop every cached real response so no real record shows in the lesson.
      qc.clear();
      setEpoch(e => e + 1);
      setRun({ lesson, index: 0, attempts: 0, errors: [], hintShown: false, justPassed: false, finished: false, restored });
      setPickerOpen(false);
      navigate(lesson.startPath);
    },
    [account, sandboxBefore, sandboxAfter, qc, navigate],
  );

  const exit = useCallback(() => {
    if (!runRef.current) return;
    stopSandbox();
    setRun(null);
    // And drop every dummy response, so none is mistaken for real data.
    qc.clear();
    setEpoch(e => e + 1);
    navigate("/app");
  }, [stopSandbox, qc, navigate]);

  // Resume after a reload: the dummy data lived in memory, so the lesson starts again from step 1.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !account) return;
    resumed.current = true;
    try {
      const saved = sessionStorage.getItem(RUN_KEY);
      if (saved) void start((JSON.parse(saved) as { lessonId: string }).lessonId, true);
    } catch {
      // ignore
    }
  }, [account, start]);

  // Signed out during a lesson (Log out, or the session ended): stop it without navigating.
  useEffect(() => {
    if (isLoaded && !isSignedIn && runRef.current) {
      stopSandbox();
      setRun(null);
    }
  }, [isLoaded, isSignedIn, stopSandbox]);

  // Keep the cookie present for as long as the lesson runs (another tab
  // starting up clears it), and take it away when this tab goes.
  const active = run !== null;
  useEffect(() => {
    if (!active) return;
    const keep = setInterval(setTutorialCookie, 2000);
    const onHide = () => clearTutorialCookie();
    const onShow = () => setTutorialCookie();
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    return () => {
      clearInterval(keep);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
    };
  }, [active]);

  // Route and on-screen checks are polled while their step is open.
  useEffect(() => {
    if (!run || run.finished) return;
    const check = run.lesson.steps[run.index].check;
    if (check.kind !== "route" && check.kind !== "dom") return;
    const evaluate = () => {
      const passed = check.kind === "route" ? check.path.test(locationRef.current) : check.test(memoryRef.current);
      if (passed) advance();
    };
    const timer = setInterval(evaluate, 300);
    return () => clearInterval(timer);
  }, [run?.index, run?.finished, run?.lesson.id, advance]);

  const next = useCallback(() => {
    const current = runRef.current;
    if (current?.lesson.steps[current.index].check.kind === "next") advance();
  }, [advance]);

  const choose = useCallback(
    (index: number) => {
      const current = runRef.current;
      if (!current || current.finished) return;
      const check = current.lesson.steps[current.index].check;
      if (check.kind !== "choice") return;
      if (index === check.correct) {
        advance();
        return;
      }
      setRun({ ...current, attempts: current.attempts + 1, errors: [check.why ?? UI.wrongChoice], justPassed: false });
    },
    [advance],
  );

  const showHint = useCallback(() => setRun(r => (r ? { ...r, hintShown: true } : r)), []);

  const value = useMemo<TutorialContextValue>(
    () => ({
      active,
      run,
      lang,
      setLang,
      progress,
      account,
      pickerOpen,
      setPickerOpen,
      start: (id: string) => void start(id),
      exit,
      next,
      choose,
      showHint,
      memory: memoryRef.current,
    }),
    [active, run, lang, setLang, progress, account, pickerOpen, start, exit, next, choose, showHint],
  );

  const onPortalPage = PORTAL_PAGES.test(location);
  return (
    <TutorialContext.Provider value={value}>
      <Fragment key={epoch}>{children}</Fragment>
      {account && active && <Suspense fallback={null}><TutorialOverlay /></Suspense>}
      {account && progressLoaded && !active && onPortalPage && <TutorialWelcome />}
    </TutorialContext.Provider>
  );
}
