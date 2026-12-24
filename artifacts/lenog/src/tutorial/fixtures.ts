/**
 * The tutorial's dummy portal: every endpoint the portal screens call during
 * a lesson, answered from invented data held in memory.
 *
 * Every name, system address, message and document here is made up. Ids start
 * at 900001 so they can never match a real record, and every system address
 * ends in `.demo.invalid`, a domain that cannot exist. Dates are worked out
 * from today, so the calendar and the task list always look current.
 *
 * `registerPortalFixtures` runs again for every lesson, from fresh copies, so
 * one lesson's changes never leak into the next.
 */
import { Routes, created, noContent, notFound, nowIso, ok, type Json, type SandboxContext, type SandboxResponse } from "./sandbox-kit";

const DAY = 86_400_000;
const at = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
const pad = (n: number) => String(n).padStart(2, "0");

/** A date in this month (local time), as the calendar sends it: YYYY-MM-DD. */
export function thisMonthDay(day: number, now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(day)}`;
}

// ─── Systems ─────────────────────────────────────────────────────────────────

export const DEMO_SYSTEM = {
  odos: 900001,
  tms: 900002,
  hsems: 900003,
  hrms: 900004,
  fms: 900005,
  crms: 900006,
} as const;

interface DemoSystem extends Json {
  id: number;
  name: string;
  description: string;
  details: string;
  modules: { name: string; description: string }[];
  hasAccess: boolean;
  requestStatus?: "pending" | "approved" | "rejected";
  requestedAt?: string;
  launchUrl?: string;
  simpleViewName?: string;
}

const SYSTEMS: DemoSystem[] = [
  {
    id: DEMO_SYSTEM.odos,
    name: "ODOS",
    simpleViewName: "Operations (ODOS)",
    description: "Operation Department Operating System",
    details: "Contracts, SRFs, invoices and the departmental report for the operation team.",
    modules: [
      { name: "Contract Management", description: "Master contracts, SRFs, quotations and invoices." },
      { name: "Facility Management", description: "Bookings, e-forms and requests." },
      { name: "Operation Report", description: "Departmental report and key results." },
    ],
    hasAccess: true,
    launchUrl: "https://odos.demo.invalid/api/auth/lenog/login",
  },
  {
    id: DEMO_SYSTEM.tms,
    name: "Task Management System",
    simpleViewName: "Tasks (TMS)",
    description: "Tasks, workload and meetings",
    details: "Your tasks, their due dates and the weekly meeting board.",
    modules: [
      { name: "My Tasks", description: "Tasks where you are the person in charge." },
      { name: "Meetings", description: "Weekly progress and action items." },
    ],
    hasAccess: true,
    launchUrl: "https://tms.demo.invalid/api/auth/lenog/login",
  },
  {
    id: DEMO_SYSTEM.hsems,
    name: "HSE Management System",
    simpleViewName: "Safety (HSEMS)",
    description: "Incidents, inspections and permits",
    details: "Report an incident, plan inspections and follow up corrective actions.",
    modules: [
      { name: "Incidents", description: "Report and investigate incidents." },
      { name: "Inspections", description: "Checklists and findings." },
    ],
    hasAccess: true,
    launchUrl: "https://hsems.demo.invalid/api/auth/lenog/login",
  },
  {
    id: DEMO_SYSTEM.hrms,
    name: "HR Management System",
    description: "Leave, claims and staff records",
    details: "Apply for leave, submit claims and update your staff record.",
    modules: [
      { name: "Leave", description: "Apply for and track leave." },
      { name: "Claims", description: "Submit and track claims." },
    ],
    hasAccess: false,
  },
  {
    id: DEMO_SYSTEM.fms,
    name: "Finance Management System",
    description: "Budgets, payments and purchase orders",
    details: "Budget tracking, payment requests and purchase orders.",
    modules: [{ name: "Payments", description: "Payment requests and approvals." }],
    hasAccess: false,
    requestStatus: "pending",
    requestedAt: at(-2 * DAY),
  },
  {
    id: DEMO_SYSTEM.crms,
    name: "Customer Relationship System",
    description: "Clients, contacts and opportunities",
    details: "Client records, contacts and the sales pipeline.",
    modules: [{ name: "Clients", description: "Client companies and contacts." }],
    hasAccess: false,
    requestStatus: "rejected",
    requestedAt: at(-9 * DAY),
  },
];

// ─── Home page ───────────────────────────────────────────────────────────────

const SHORTCUTS = [
  { slot: 1, label: "Apply for leave", status: "ready", redirectTo: "https://hrms.demo.invalid/leave/new" },
  { slot: 2, label: "Raise an IT ticket", status: "ready", redirectTo: "https://tickets.demo.invalid/new" },
  { slot: 3, label: "Book a meeting room", status: "ready", redirectTo: "https://odos.demo.invalid/facility/bookings" },
  { slot: 4, label: "Staff handbook", status: "unavailable", redirectTo: "" },
];

export const DEMO_PEOPLE = {
  aina: "Aina Rahman",
  kumar: "Kumar Selvam",
  meiLing: "Mei Ling Tan",
  faizal: "Faizal Hakim",
} as const;

const PRESENCE = () => [
  { accountId: "demo-aina", fullName: DEMO_PEOPLE.aina, online: true, lastSeenAt: at(-20_000) },
  { accountId: "demo-kumar", fullName: DEMO_PEOPLE.kumar, online: true, lastSeenAt: at(-45_000), systemId: DEMO_SYSTEM.tms, systemName: "Task Management System", systemOpenedAt: at(-6 * 60_000) },
  { accountId: "demo-meiling", fullName: DEMO_PEOPLE.meiLing, online: true, lastSeenAt: at(-70_000) },
  { accountId: "demo-faizal", fullName: DEMO_PEOPLE.faizal, online: false, lastSeenAt: at(-25 * 60_000), systemId: DEMO_SYSTEM.odos, systemName: "ODOS", systemOpenedAt: at(-12 * 60_000) },
];

export const OVERDUE_TASK = "Submit the monthly HSE inspection report";

// Demo Max Dev Diaries entries, newest first, dated relative to today so the card always looks current.
const DEV_DIARIES = () => {
  const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
  return [
    { id: 3, title: "Demo: faster sign in to every system", summary: "Practice entry for the tutorial.", benefit: "Shows how diary entries look.", system: "los", kind: "improvement", deliveredOn: day(1), ticketRefs: ["#901"], requestedBy: "Operation", source: "ticket" },
    { id: 2, title: "Demo: new report in HRMS", summary: "Practice entry for the tutorial.", benefit: "Shows how diary entries look.", system: "hrms", kind: "new", deliveredOn: day(4), ticketRefs: [], requestedBy: "HR", source: "project" },
    { id: 1, title: "Demo: dates fixed in HSE MS", summary: "Practice entry for the tutorial.", benefit: "Shows how diary entries look.", system: "hsems", kind: "fix", deliveredOn: day(9), ticketRefs: [], requestedBy: null, source: "project" },
  ];
};

const TMS_TASKS = () => {
  const task = (id: string, title: string, offsetDays: number | null, extra: Json = {}) => ({
    id, title, status: "todo", currentStatus: null, priority: "medium",
    dueDate: offsetDays === null ? null : at(offsetDays * DAY), department: "Operations", parentTitle: null,
    url: `https://tms.demo.invalid/tasks/${id}`, ...extra,
  });
  const items = [
    task("demo-1", OVERDUE_TASK, -2, { priority: "high" }),
    task("demo-2", "Prepare the toolbox talk slides", 0, { status: "in_progress", currentStatus: "in_progress" }),
    task("demo-3", "Collect three vendor quotations", 2, { parentTitle: "Pump overhaul at Plant 1" }),
    task("demo-4", "Review contractor permits", 9, { priority: "low" }),
    task("demo-5", "Update the emergency contact list", null),
  ];
  return { state: "ok", openUrl: "https://tms.demo.invalid/api/auth/lenog/login", total: items.length, items, fetchedAt: nowIso(), stale: false };
};

// ─── Announcements ───────────────────────────────────────────────────────────

export const DEMO_ANNOUNCEMENT = {
  claims: "Year end: submit your claims by 19 December",
  safety: "New safety induction video",
  closed: "Office closed for the public holiday",
  draft: "Family day photos (draft)",
} as const;

interface DemoAnnouncement extends Json {
  id: number;
  title: string;
  summary: string;
  body: string;
  linkUrl?: string;
  imageUrl?: string;
  startsAt?: string;
  endsAt?: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  visible: boolean;
  sortOrder: number;
}

const ANNOUNCEMENTS = (): DemoAnnouncement[] => [
  {
    id: 900101, title: DEMO_ANNOUNCEMENT.claims, sortOrder: 0, visible: true,
    summary: "Finance closes the year on 19 December. Claims sent after that date are paid in January.",
    body: "Submit every claim for this year in HRMS by 19 December.\nAttach the receipts as PDF or photos.\nClaims sent after 19 December are paid with the January salary.",
    authorName: DEMO_PEOPLE.aina, createdAt: at(-3 * DAY), updatedAt: at(-3 * DAY),
  },
  {
    id: 900102, title: DEMO_ANNOUNCEMENT.safety, sortOrder: 1, visible: true,
    summary: "Every site visitor and new joiner watches it before their first site visit.",
    body: "The new safety induction video is 12 minutes long. Watch it before your first site visit and tell your supervisor when you have finished.",
    authorName: DEMO_PEOPLE.faizal, createdAt: at(-6 * DAY), updatedAt: at(-6 * DAY),
  },
  {
    id: 900103, title: DEMO_ANNOUNCEMENT.closed, sortOrder: 2, visible: true,
    summary: "The office and the help desk are closed. Site emergencies: call the duty manager.",
    body: "The office is closed for the public holiday. For a site emergency call the duty manager on 012 000 0000 (demo number).",
    startsAt: at(5 * DAY), authorName: DEMO_PEOPLE.aina, createdAt: at(-1 * DAY), updatedAt: at(-1 * DAY),
  },
  {
    id: 900104, title: DEMO_ANNOUNCEMENT.draft, sortOrder: 3, visible: false,
    summary: "Photos from family day, ready to publish after review.",
    body: "Draft. Waiting for the photos to be reviewed.",
    authorName: DEMO_PEOPLE.meiLing, createdAt: at(-1 * DAY), updatedAt: at(-1 * DAY),
  },
];

function announcementStatus(a: DemoAnnouncement, now = Date.now()) {
  if (!a.visible) return "hidden";
  if (a.startsAt && new Date(a.startsAt).getTime() > now) return "scheduled";
  if (a.endsAt && new Date(a.endsAt).getTime() <= now) return "ended";
  return "live";
}

// ─── Calendar, notices, documents and chat ───────────────────────────────────

export const DEMO_REMINDER = { drill: "Fire drill at Block A", townHall: "Town hall meeting", payroll: "Payroll cut off" } as const;
export const DEMO_REMINDER_DAY = { drill: 9, townHall: 15, payroll: 20 } as const;

interface DemoReminder { id: number; title: string; details: string; startDate: string; endDate: string }

const REMINDERS = (): DemoReminder[] => [
  { id: 900201, title: DEMO_REMINDER.drill, details: "Assemble at the car park when the alarm sounds.", startDate: thisMonthDay(DEMO_REMINDER_DAY.drill), endDate: thisMonthDay(DEMO_REMINDER_DAY.drill) },
  { id: 900202, title: DEMO_REMINDER.townHall, details: "Main hall, 9 am. Both days.", startDate: thisMonthDay(DEMO_REMINDER_DAY.townHall), endDate: thisMonthDay(DEMO_REMINDER_DAY.townHall + 1) },
  { id: 900203, title: DEMO_REMINDER.payroll, details: "Overtime and claims after this date go to next month.", startDate: thisMonthDay(DEMO_REMINDER_DAY.payroll), endDate: thisMonthDay(DEMO_REMINDER_DAY.payroll) },
];

const NOTICES = () => [
  { id: 900301, title: "Lift maintenance at Block B", content: "The Block B lift is closed on Saturday from 8 am to 1 pm. Please use the stairs." },
  { id: 900302, title: "New visitor parking", content: "Visitors now park at bays V1 to V8 beside the guard house." },
];

export const DEMO_FILE = { contacts: "Office hours and contacts.txt", holidays: "Public holidays.csv" } as const;
export const IT_SUPPORT_EXTENSION = "2255";

const FILE_CONTENT: Record<number, string> = {
  900401: [
    "LENOG OFFICE HOURS AND CONTACTS (DEMO)",
    "",
    "Office hours: Monday to Friday, 8.30 am to 5.30 pm",
    "Reception: extension 1000",
    `IT support: extension ${IT_SUPPORT_EXTENSION}`,
    "HR: extension 3100",
    "Site emergencies: duty manager, 012 000 0000",
  ].join("\n"),
  900402: ["Date,Holiday (demo)", "1 January,New Year", "1 May,Labour Day", "31 August,National Day", "25 December,Christmas Day"].join("\n"),
};

interface DemoFile { id: number; name: string; contentType: string; size: number; updatedAt: string }

const FILES = (): DemoFile[] => [
  { id: 900401, name: DEMO_FILE.contacts, contentType: "text/plain", size: FILE_CONTENT[900401].length, updatedAt: at(-4 * DAY) },
  { id: 900402, name: DEMO_FILE.holidays, contentType: "text/csv", size: FILE_CONTENT[900402].length, updatedAt: at(-20 * DAY) },
];

const HR_FILES = () => [
  { id: 900501, section: "handbook", name: "Employee Handbook (demo).txt", contentType: "text/plain", size: 2048, updatedAt: at(-30 * DAY) },
  { id: 900502, section: "memos", name: "Memo on public holidays (demo).txt", contentType: "text/plain", size: 1024, updatedAt: at(-6 * DAY) },
  { id: 900503, section: "policies", name: "Leave policy (demo).txt", contentType: "text/plain", size: 1536, updatedAt: at(-45 * DAY) },
];

export const CHAT_QUESTION_BY = DEMO_PEOPLE.meiLing;

const MESSAGES = () => {
  const m = (id: number, sender: string, body: string, minutesAgo: number) => ({
    id, senderId: `demo-${sender.split(" ")[0].toLowerCase()}`, senderName: sender, body, createdAt: at(-minutesAgo * 60_000),
  });
  // Newest first, as the real API sends a page.
  return [
    m(900505, DEMO_PEOPLE.kumar, "Slides for the toolbox talk are in TMS, under today's meeting.", 4),
    m(900504, DEMO_PEOPLE.meiLing, "Does anyone know where the toolbox talk slides are?", 9),
    m(900503, DEMO_PEOPLE.faizal, "Reminder: fire drill at Block A next week. Please read the notice board.", 55),
    m(900502, DEMO_PEOPLE.aina, "Good morning all. Claims close on 19 December, see the announcement.", 130),
    m(900501, DEMO_PEOPLE.kumar, "Welcome to the shared chat. Everyone signed in to the portal can read it.", 60 * 26),
  ];
};

function contentTypeFor(name: string): string {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", txt: "text/plain", csv: "text/csv" }[ext] ?? "application/octet-stream";
}

// ─── The routes ──────────────────────────────────────────────────────────────

export function registerPortalFixtures(routes: Routes, ctx: SandboxContext): void {
  const systems = structuredClone(SYSTEMS);
  const prefs = { tab: "all" as "all" | "pinned", systemsView: "simple" as "detailed" | "simple", pinnedSystemIds: [] as number[] };
  const announcements = ANNOUNCEMENTS();
  let nextAnnouncementId = 990101;
  let reminders = REMINDERS();
  let nextReminderId = 990201;
  let notices = NOTICES();
  let nextNoticeId = 990301;
  const info = { title: "Company documents", files: FILES() };
  let nextFileId = 990401;
  const messages = MESSAGES();
  let nextMessageId = 990501;

  // The learner sees their own name and email, with every portal role a lesson teaches.
  // Never Superadmin or System Admin: those screens are not taught.
  routes.get("/api/me", () => ({
    id: ctx.user.id,
    email: ctx.user.email,
    fullName: ctx.user.fullName,
    role: "user",
    announcer: true,
    roles: ["user", "announcer", "general_info_admin"],
    departmentId: null,
  }));

  // Systems and the home page.
  const accountSystem = (s: DemoSystem) => {
    const { launchUrl, requestStatus, requestedAt, ...rest } = s;
    return { ...rest, ...(s.hasAccess ? { launchUrl } : {}), ...(requestStatus ? { requestStatus, requestedAt } : {}) };
  };
  routes.get("/api/account/systems", () => systems.map(accountSystem));
  routes.add("GET", "/api/account/systems/:id/launch", (_req, m) => {
    const system = systems.find(s => String(s.id) === m[1]);
    return system?.hasAccess && system.launchUrl ? ok({ redirectTo: system.launchUrl }) : { status: 403, body: { error: "You don't have access to this system." } };
  });
  routes.get("/api/systems", () => systems.filter(s => s.hasAccess).map(({ id, name, description, details, modules, launchUrl }) => ({ id, name, description, details, modules, launchUrl })));
  routes.add("POST", "/api/access-requests", req => {
    const system = systems.find(s => s.id === Number(req.body?.systemId));
    if (!system) return notFound("System");
    if (system.hasAccess) return { status: 400, body: { error: "You already have access to this system." } };
    const already = system.requestStatus === "pending";
    system.requestStatus = "pending";
    system.requestedAt = nowIso();
    return ok({ message: already ? "You've already requested access to this system. The superadmin will review it." : "Request sent. The superadmin will review it." });
  });
  routes.get("/api/account/homepage-preferences", () => prefs);
  routes.add("PUT", "/api/account/homepage-preferences", req => {
    const tab = req.body?.tab;
    if (tab !== "all" && tab !== "pinned") return { status: 400, body: { error: "Choose All Systems or My Pinned Systems." } };
    prefs.tab = tab;
    return ok({ message: "Saved." });
  });
  routes.add("PUT", "/api/account/homepage-preferences/systems-view", req => {
    const view = req.body?.systemsView;
    if (view !== "detailed" && view !== "simple") return { status: 400, body: { error: "Choose a view." } };
    prefs.systemsView = view;
    return ok({ message: "Saved." });
  });
  routes.add("PUT", "/api/account/system-pins/:id", (req, m) => {
    const id = Number(m[1]);
    const system = systems.find(s => s.id === id);
    if (!system?.hasAccess) return { status: 403, body: { error: "Access is required to pin this system." } };
    prefs.pinnedSystemIds = req.body?.pinned === true
      ? [...new Set([...prefs.pinnedSystemIds, id])]
      : prefs.pinnedSystemIds.filter(p => p !== id);
    return ok({ message: "Saved." });
  });
  routes.get("/api/account/homepage-shortcuts", () => SHORTCUTS.map(({ slot, label, status }) => ({ slot, label, status })));
  routes.add("GET", "/api/account/homepage-shortcuts/:slot/launch", (_req, m) => {
    const shortcut = SHORTCUTS.find(s => String(s.slot) === m[1]);
    return shortcut?.status === "ready" ? ok({ redirectTo: shortcut.redirectTo }) : { status: 409, body: { error: "This shortcut is unavailable." } };
  });
  routes.get("/api/presence", () => PRESENCE());
  routes.get("/api/account/tms-tasks", () => TMS_TASKS());
  routes.json("/api/navigation/status", { enabled: false });
  routes.get("/api/navigation/systems", () => systems.filter(s => s.hasAccess).map(s => ({ id: s.id, name: s.name, launchUrl: s.launchUrl })));

  // Passwords are never sent anywhere during a lesson.
  routes.add("POST", "/api/account/password", () => ({
    status: 403,
    body: { error: "Tutorial mode: passwords are never changed during a lesson. Nothing was sent." },
  }));

  // Announcements: staff see live ones in order; managers see them all.
  const ordered = () => [...announcements].sort((a, b) => a.sortOrder - b.sortOrder);
  const managed = (a: DemoAnnouncement) => ({ ...a, status: announcementStatus(a) });
  const publicView = ({ visible: _v, sortOrder: _s, ...a }: DemoAnnouncement) => a;
  routes.get("/api/announcements", () => ordered().filter(a => announcementStatus(a) === "live").map(publicView));
  routes.get("/api/manage/announcements", () => ordered().map(managed));
  const applyAnnouncement = (row: DemoAnnouncement, body: Json): SandboxResponse | null => {
    const title = String(body.title ?? "").trim();
    if (!title) return { status: 400, body: { error: "Enter a title." } };
    Object.assign(row, {
      title,
      summary: String(body.summary ?? ""),
      body: String(body.body ?? ""),
      linkUrl: body.linkUrl ? String(body.linkUrl) : undefined,
      visible: body.visible !== false,
      startsAt: body.startsAt ? String(body.startsAt) : undefined,
      endsAt: body.endsAt ? String(body.endsAt) : undefined,
      updatedAt: nowIso(),
    });
    // A chosen banner stays in this browser only; it is shown from memory.
    if (typeof body.image === "string") row.imageUrl = body.image;
    if (body.removeImage === true) delete row.imageUrl;
    return null;
  };
  routes.add("POST", "/api/manage/announcements", req => {
    const row: DemoAnnouncement = {
      id: nextAnnouncementId++, title: "", summary: "", body: "", visible: true, sortOrder: -1,
      authorName: ctx.user.fullName, createdAt: nowIso(), updatedAt: nowIso(),
    };
    const refusal = applyAnnouncement(row, req.body ?? {});
    if (refusal) return refusal;
    // New announcements go first.
    announcements.unshift(row);
    ordered().forEach((a, i) => { a.sortOrder = i; });
    return created(managed(row));
  });
  routes.add("PUT", "/api/manage/announcements/order", req => {
    const ids = Array.isArray(req.body?.ids) ? (req.body.ids as unknown[]).map(Number) : [];
    if (ids.length !== announcements.length || !announcements.every(a => ids.includes(a.id))) {
      return { status: 409, body: { error: "The list changed. Refresh and try again." } };
    }
    ids.forEach((id, i) => { announcements.find(a => a.id === id)!.sortOrder = i; });
    return ok(ordered().map(managed));
  });
  routes.add("PUT", "/api/manage/announcements/:id", (req, m) => {
    const row = announcements.find(a => String(a.id) === m[1]);
    if (!row) return notFound("Announcement");
    return applyAnnouncement(row, req.body ?? {}) ?? ok(managed(row));
  });
  routes.add("DELETE", "/api/manage/announcements/:id", (_req, m) => {
    const index = announcements.findIndex(a => String(a.id) === m[1]);
    if (index < 0) return notFound("Announcement");
    announcements.splice(index, 1);
    return ok({ message: "Announcement removed." });
  });

  // Shared calendar.
  routes.get("/api/calendar/reminders", req => {
    const month = req.query.get("month") ?? thisMonthDay(1).slice(0, 7);
    const first = `${month}-01`;
    const last = `${month}-31`;
    return reminders.filter(r => r.startDate <= last && r.endDate >= first).sort((a, b) => a.startDate.localeCompare(b.startDate));
  });
  const reminderFrom = (body: Json | null) => {
    const title = String(body?.title ?? "").trim();
    const startDate = String(body?.startDate ?? "");
    const endDate = String(body?.endDate || startDate);
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
    return { title, details: String(body?.details ?? ""), startDate, endDate: endDate < startDate ? startDate : endDate };
  };
  routes.add("POST", "/api/manage/calendar/reminders", req => {
    const values = reminderFrom(req.body);
    if (!values) return { status: 400, body: { error: "Enter a title and a start date." } };
    const row = { id: nextReminderId++, ...values };
    reminders.push(row);
    return created(row);
  });
  routes.add("PUT", "/api/manage/calendar/reminders/:id", (req, m) => {
    const row = reminders.find(r => String(r.id) === m[1]);
    const values = reminderFrom(req.body);
    if (!row) return notFound("Reminder");
    if (!values) return { status: 400, body: { error: "Enter a title and a start date." } };
    Object.assign(row, values);
    return ok(row);
  });
  routes.add("DELETE", "/api/manage/calendar/reminders/:id", (_req, m) => {
    reminders = reminders.filter(r => String(r.id) !== m[1]);
    return noContent();
  });

  // Max Dev Diaries: read only demo entries for the home page card and the diary page.
  const diaries = DEV_DIARIES();
  routes.get("/api/dev-diaries", () => ({ entries: diaries }));
  routes.get("/api/manage/dev-diaries", () => ({ entries: diaries.map(entry => ({ ...entry, visible: true, sourceKey: `story:demo-${entry.id}`, editedByName: null, editedAt: null })) }));

  // Notice board.
  routes.get("/api/notices", () => notices);
  routes.add("POST", "/api/manage/notices", req => {
    const title = String(req.body?.title ?? "").trim();
    const content = String(req.body?.content ?? "").trim();
    if (!title || !content) return { status: 400, body: { error: "Enter a title and the notice." } };
    const row = { id: nextNoticeId++, title, content };
    notices = [row, ...notices];
    return created(row);
  });
  routes.add("PUT", "/api/manage/notices/:id", (req, m) => {
    const row = notices.find(n => String(n.id) === m[1]);
    if (!row) return notFound("Notice");
    Object.assign(row, { title: String(req.body?.title ?? row.title).trim(), content: String(req.body?.content ?? row.content).trim() });
    return ok(row);
  });
  routes.add("DELETE", "/api/manage/notices/:id", (_req, m) => {
    notices = notices.filter(n => String(n.id) !== m[1]);
    return noContent();
  });

  // General info: the shared document box.
  routes.get("/api/general-info", () => info);
  routes.add("GET", "/api/general-info/files/:id/content", (_req, m) => {
    const id = Number(m[1]);
    const file = info.files.find(f => f.id === id);
    if (!file) return notFound("File");
    // Files uploaded during a lesson never leave the browser; there is nothing to show.
    const text = FILE_CONTENT[id] ?? "This file was added during the lesson. Its content stays on your computer and is not kept.";
    return { status: 200, body: text, contentType: "text/plain; charset=utf-8" };
  });
  routes.add("PUT", "/api/manage/general-info", req => {
    const title = String(req.body?.title ?? "").trim();
    if (!title) return { status: 400, body: { error: "Enter a name for the box." } };
    info.title = title;
    return ok({ title });
  });
  routes.add("POST", "/api/manage/general-info/files", req => {
    const name = req.query.get("name") ?? "Document";
    const row = { id: nextFileId++, name, contentType: contentTypeFor(name), size: Number(req.body?.size ?? 0), updatedAt: nowIso() };
    info.files = [row, ...info.files];
    return created(row);
  });
  routes.add("PUT", "/api/manage/general-info/files/:id", (req, m) => {
    const row = info.files.find(f => String(f.id) === m[1]);
    if (!row) return notFound("File");
    const name = req.query.get("name") ?? row.name;
    Object.assign(row, { name, contentType: contentTypeFor(name), size: Number(req.body?.size ?? row.size), updatedAt: nowIso() });
    return ok(row);
  });
  routes.add("DELETE", "/api/manage/general-info/files/:id", (_req, m) => {
    info.files = info.files.filter(f => String(f.id) !== m[1]);
    return noContent();
  });

  // HR documents: read only in the lessons.
  const hrFiles = HR_FILES();
  routes.get("/api/hr-documents", () => ({ files: hrFiles }));
  routes.add("GET", "/api/hr-documents/:id/content", (_req, m) => {
    const file = hrFiles.find(f => String(f.id) === m[1]);
    if (!file) return notFound("File");
    return { status: 200, body: `${file.name}\n\nThis is a demo file for the tutorial.`, contentType: "text/plain; charset=utf-8" };
  });

  // Shared chat.
  routes.get("/api/messages", () => ({ messages }));
  routes.add("POST", "/api/messages", req => {
    const body = String(req.body?.body ?? "").trim();
    if (!body) return { status: 400, body: { error: "Write a message first." } };
    const row = { id: nextMessageId++, senderId: ctx.user.id, senderName: ctx.user.fullName, body, createdAt: nowIso() };
    messages.unshift(row);
    return created(row);
  });
}

export type { Json };
