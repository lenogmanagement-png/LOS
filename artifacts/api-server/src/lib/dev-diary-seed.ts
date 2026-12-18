/* Max Dev Diaries backfill: work delivered before the diary existed.

   Tickets come from the Ticket Management System (closed or done, 13 Oct to 9 Dec 2026, read through its
   intake feed on 18 Dec 2026). Development work comes from the pull requests merged on GitHub from
   1 Dec 2026, grouped by feature. Left out on purpose: Project Hub tickets (#40, #41, #65 to #77 on Project
   Hub), test tickets (#64), access requests that needed no development (#34, #42), and internal tooling
   that staff never see (update scripts, test fixes, workflow and documentation changes).

   Inserted at start only when the key is missing, so editing or hiding an entry in the portal sticks.
   Keys match what the hourly development check sends ("ticket:<n>", "pr:<repo>:<n>", "story:<name>"),
   so the same work is never listed twice. Dates are when the ticket closed or the work was merged. */

export type SeedItem = {
  sourceKey: string;
  source: "ticket" | "project";
  title: string;
  summary: string;
  benefit?: string;
  system: string;
  kind: string;
  deliveredOn: string;
  ticketRefs?: string[];
  requestedBy?: string | null;
};

export const DEV_DIARY_SEED: SeedItem[] = [
  /* ---------- October 2026: tickets ---------- */
  {
    sourceKey: "ticket:1", source: "ticket", system: "los", kind: "improvement", deliveredOn: "2026-10-14", ticketRefs: ["#1"],
    title: "Open a system straight from its card on the portal home page",
    summary: "Each system card on Lenog Portal now has its own Open System button, and system names, subtitles and modules follow one standard layout.",
    benefit: "One click instead of opening a dropdown first, and every card reads the same way, so staff find the right system faster.",
  },
  {
    sourceKey: "ticket:3", source: "ticket", system: "los", kind: "new", deliveredOn: "2026-10-14", ticketRefs: ["#3"], requestedBy: "Operation",
    title: "Jump from one system to another without going back to the portal",
    summary: "A Switch System shortcut lets staff move between the systems they can access directly.",
    benefit: "Saves a round trip through the portal home page every time someone works across two systems.",
  },
  {
    sourceKey: "ticket:4", source: "ticket", system: "ticketing", kind: "improvement", deliveredOn: "2026-10-14", ticketRefs: ["#4"], requestedBy: "Operation",
    title: "Lenog logo added to the Ticket System",
    summary: "The Ticket System now carries the official Lenog logo.",
    benefit: "Makes it clear the Ticket System is an official Lenog system, consistent with the others.",
  },
  {
    sourceKey: "ticket:10", source: "ticket", system: "odos", kind: "improvement", deliveredOn: "2026-10-19", ticketRefs: ["#10"], requestedBy: "Operation",
    title: "Active tab for contracts",
    summary: "A new Active tab filters the list to running jobs only and hides closed ones.",
    benefit: "Staff see the work in progress at a glance instead of scrolling past finished jobs.",
  },
  {
    sourceKey: "ticket:22", source: "ticket", system: "hrms", kind: "new", deliveredOn: "2026-10-19", ticketRefs: ["#22"], requestedBy: "HR",
    title: "Satisfaction dashboard split into eNPS and ESI",
    summary: "The Satisfaction page now has eNPS and ESI sections, each broken into its themes with a donut chart showing the satisfaction percentage.",
    benefit: "HR and management can see which part of the employee experience scores well or needs attention, not just one overall number.",
  },
  {
    sourceKey: "ticket:24", source: "ticket", system: "hrms", kind: "new", deliveredOn: "2026-10-19", ticketRefs: ["#24"], requestedBy: "HR",
    title: "Employee Training Directory and training records",
    summary: "A central directory lists every employee with their training hours KPI, hours completed, certificates, uploaded documents and the courses they attended.",
    benefit: "Training records live in one place instead of separate files, so HR can check who is on track and find certificates quickly.",
  },
  {
    sourceKey: "ticket:23", source: "ticket", system: "hrms", kind: "new", deliveredOn: "2026-10-20", ticketRefs: ["#23"], requestedBy: "HR",
    title: "Import satisfaction survey results from Excel",
    summary: "HR uploads the survey results file and the system calculates the satisfaction percentages and fills the eNPS and ESI charts.",
    benefit: "Removes the manual calculation work after every survey and avoids spreadsheet mistakes.",
  },
  {
    sourceKey: "ticket:25", source: "ticket", system: "hrms", kind: "new", deliveredOn: "2026-10-20", ticketRefs: ["#25"], requestedBy: "HR",
    title: "Training dashboard with department budgets and completion",
    summary: "The Training dashboard tracks the yearly training budget by department, training records for each year and completion of training hours.",
    benefit: "HR can follow budget use and training progress per department in one view, year by year.",
  },
  {
    sourceKey: "story:hrms-oct-dashboard-fixes", source: "ticket", system: "hrms", kind: "fix", deliveredOn: "2026-10-21", ticketRefs: ["#13", "#14", "#15"], requestedBy: "HR",
    title: "Correct headcount, new hire and gender figures on the HRMS dashboard",
    summary: "Total headcount now counts FTE and ICS staff only and matches the dashboard, the New Hires by Month graph was corrected, and the Gender Distribution chart shows percentages for both male and female.",
    benefit: "The numbers HR presents now match reality, so reports to management can be trusted.",
  },
  {
    sourceKey: "story:hrms-oct-education", source: "ticket", system: "hrms", kind: "improvement", deliveredOn: "2026-10-21", ticketRefs: ["#11", "#12"], requestedBy: "HR",
    title: "Clearer education level records",
    summary: "The education level list has a No Certificate option, and clicking a bar on the Education Level graph lists each employee with their field of study.",
    benefit: "Every employee can be recorded accurately, and HR can see who holds which qualification without a separate report.",
  },
  {
    sourceKey: "ticket:19", source: "ticket", system: "hrms", kind: "improvement", deliveredOn: "2026-10-21", ticketRefs: ["#19"], requestedBy: "HR",
    title: "Grade levels shown beside each position",
    summary: "Grade Level by Departments now shows the grade (G1, G2, G3 and so on) next to every position in each department.",
    benefit: "Makes the structure of each department easy to read and compare.",
  },
  {
    sourceKey: "ticket:20", source: "ticket", system: "hrms", kind: "new", deliveredOn: "2026-10-21", ticketRefs: ["#20"], requestedBy: "HR",
    title: "Employees by work location chart",
    summary: "The Hiring Pipeline shows how many employees work in each location, such as Bintulu, Labuan, Kuala Lumpur and Johor.",
    benefit: "Helps HR plan hiring and support where the workforce actually is.",
  },
  {
    sourceKey: "ticket:21", source: "ticket", system: "hrms", kind: "new", deliveredOn: "2026-10-21", ticketRefs: ["#21"], requestedBy: "HR",
    title: "Probation end reminder",
    summary: "HRMS reminds HR when an employee nears the end of the 3 month probation, and highlights the due date in red.",
    benefit: "No confirmation review is missed or done late.",
  },
  {
    sourceKey: "ticket:9", source: "ticket", system: "hsems", kind: "new", deliveredOn: "2026-10-21", ticketRefs: ["#6", "#9"], requestedBy: "Operation",
    title: "Release Letter module in HSE Admin",
    summary: "Release letters are created in HSE MS with a running number, dates, effective period, manpower details and approval, using one template for a single person and another for a group.",
    benefit: "Replaces the shared drive templates, so every letter is numbered, approved and easy to find again.",
  },
  {
    sourceKey: "ticket:33", source: "ticket", system: "odos", kind: "improvement", deliveredOn: "2026-10-21", ticketRefs: ["#33"], requestedBy: "Operation",
    title: "Salary range in the Support Service Schedule of Rate",
    summary: "The Support Service Schedule of Rate now shows a salary range for each position.",
    benefit: "Gives the team the pay reference they need when preparing rates, without a separate sheet.",
  },
  {
    sourceKey: "ticket:17", source: "ticket", system: "hsems", kind: "fix", deliveredOn: "2026-10-22", ticketRefs: ["#17"], requestedBy: "Operation",
    title: "PPE inspection checklist answers corrected",
    summary: "On the PPE inspection checklist, the items where Yes means a problem now expect No as the good answer.",
    benefit: "Inspection results now flag real issues instead of marking them as fine.",
  },
  {
    sourceKey: "ticket:26", source: "ticket", system: "hrms", kind: "improvement", deliveredOn: "2026-10-22", ticketRefs: ["#26"], requestedBy: "HR",
    title: "Work location picked from a list",
    summary: "Work Location in the Employee Directory is chosen from a list of Malaysian states instead of typed by hand.",
    benefit: "Locations are spelled the same way everywhere, so reports and charts group staff correctly.",
  },
  {
    sourceKey: "ticket:27", source: "ticket", system: "hsems", kind: "fix", deliveredOn: "2026-10-22", ticketRefs: ["#27"], requestedBy: "Operation",
    title: "Checklist records open again",
    summary: "Opening a saved checklist record showed a blank page. Records now open with their details.",
    benefit: "Past inspections can be reviewed and followed up again.",
  },
  {
    sourceKey: "ticket:32", source: "ticket", system: "hrms", kind: "fix", deliveredOn: "2026-10-22", ticketRefs: ["#32"], requestedBy: "HR",
    title: "Training hours completed now add up",
    summary: "Hours recorded in a staff member's training details now count towards Training Hours Completed in the directory.",
    benefit: "The directory shows true progress against each person's training KPI.",
  },
  {
    sourceKey: "ticket:2", source: "ticket", system: "ticketing", kind: "new", deliveredOn: "2026-10-23", ticketRefs: ["#2"], requestedBy: "Operation",
    title: "CAPA register and approval in the Ticket System",
    summary: "Corrective and preventive actions get their own register and approval workflow, separate from repair and improvement tickets.",
    benefit: "CAPA follow up is tracked in a system instead of spreadsheets, with a clear owner and approval for each record.",
  },
  {
    sourceKey: "ticket:5", source: "ticket", system: "ticketing", kind: "new", deliveredOn: "2026-10-23", ticketRefs: ["#5"], requestedBy: "Operation",
    title: "How fast we resolve tickets",
    summary: "The Ticket System measures the time from request to resolution and marks in red any ticket open too long for its priority: 5 days for High, 10 for Medium and 30 for Low.",
    benefit: "Gives a clear KPI on response speed and shows at once which requests are falling behind.",
  },
  {
    sourceKey: "story:hrms-oct-training", source: "ticket", system: "hrms", kind: "improvement", deliveredOn: "2026-10-23", ticketRefs: ["#36", "#37", "#38"], requestedBy: "HR",
    title: "Training dashboard shows budget used and staff who left",
    summary: "The Department Training Summary is now a set of charts at the top of the dashboard, training records carry the course price, and records of resigned employees stay in the directory and charts in their own colour.",
    benefit: "HR sees how much of the budget is spent and keeps a complete training history, including people who have left.",
  },
  {
    sourceKey: "ticket:18", source: "ticket", system: "hsems", kind: "new", deliveredOn: "2026-10-25", ticketRefs: ["#18"], requestedBy: "Operation",
    title: "UAUC reporting in HSE MS",
    summary: "A new UAUC module lets anyone report an unsafe act or unsafe condition, by scanning a QR code or entering it in the system.",
    benefit: "Makes it quick for everyone to report hazards, so they are recorded and closed out instead of forgotten.",
  },
  {
    sourceKey: "ticket:35", source: "ticket", system: "hrms", kind: "improvement", deliveredOn: "2026-10-26", ticketRefs: ["#35"], requestedBy: "HR",
    title: "Manpower database linked from Operations to HRMS",
    summary: "Updates to the overall manpower database in the Operations System now appear in HRMS automatically, with extra details HR needs.",
    benefit: "HR no longer keeps a second copy of the manpower list by hand, and both teams see the same people.",
  },
  {
    sourceKey: "story:hrms-oct-dashboard-look", source: "ticket", system: "hrms", kind: "improvement", deliveredOn: "2026-10-28", ticketRefs: ["#43", "#44", "#45", "#46", "#47"], requestedBy: "HR",
    title: "One look and a year filter across the HRMS dashboard",
    summary: "The Satisfaction and Training dashboards now use the Lenog green theme and standard sizes, the Main Summary and Demographics have a year filter, the Hiring Pipeline graphs sit side by side, and the Engineering headcount percentage shows again.",
    benefit: "A consistent dashboard that is easier to present, and figures can be compared year by year.",
  },
  {
    sourceKey: "ticket:28", source: "ticket", system: "los", kind: "improvement", deliveredOn: "2026-10-29", ticketRefs: ["#28"], requestedBy: "Operation",
    title: "Arrange system cards and show the ones you can use first",
    summary: "Staff can pin and reorder system cards on the portal home page, and systems they can open are listed first.",
    benefit: "The systems people use most are always at the top, so they get to work faster.",
  },
  {
    sourceKey: "ticket:39", source: "ticket", system: "all", kind: "improvement", deliveredOn: "2026-10-29", ticketRefs: ["#39"], requestedBy: "Operation",
    title: "Dashboard chart labels no longer overlap",
    summary: "Data labels on dashboard charts are placed so they do not sit on top of each other.",
    benefit: "Charts stay readable during live presentations.",
  },

  /* ---------- November 2026: tickets ---------- */
  {
    sourceKey: "ticket:30", source: "ticket", system: "los", kind: "new", deliveredOn: "2026-11-04", ticketRefs: ["#30"], requestedBy: "Operation",
    title: "Peak usage by day, week and month",
    summary: "A line chart shows the times, days and weeks when the systems are used most.",
    benefit: "Helps plan updates and support around the busiest hours.",
  },
  {
    sourceKey: "ticket:31", source: "ticket", system: "ticketing", kind: "improvement", deliveredOn: "2026-11-05", ticketRefs: ["#31"], requestedBy: "Operation",
    title: "Number of tickets shown on each bar",
    summary: "The ticket chart shows the number of tickets submitted on top of each bar.",
    benefit: "The figures can be read off the chart directly during reviews.",
  },
  {
    sourceKey: "ticket:53", source: "ticket", system: "hsems", kind: "fix", deliveredOn: "2026-11-05", ticketRefs: ["#53"], requestedBy: "Operation",
    title: "Release letters can be approved again",
    summary: "The Approve button on release letters did not respond. It works again.",
    benefit: "Release letters reach the people who need them without delay.",
  },
  {
    sourceKey: "ticket:29", source: "ticket", system: "all", kind: "improvement", deliveredOn: "2026-11-10", ticketRefs: ["#29"], requestedBy: "Operation",
    title: "Same icons and a Switch System button in every system",
    summary: "Home, theme and other header icons follow one standard across the systems, and each system's top bar has a button to switch to another system.",
    benefit: "Every system feels familiar, and staff move between systems without going back to the portal.",
  },
  {
    sourceKey: "ticket:49", source: "ticket", system: "crms", kind: "new", deliveredOn: "2026-11-10", ticketRefs: ["#49"], requestedBy: "Sales",
    title: "SWEC code database in the CRM",
    summary: "The CRM dashboard now includes the trading SWEC code database.",
    benefit: "Sales can look up SWEC codes inside the CRM instead of a separate list.",
  },
  {
    sourceKey: "ticket:50", source: "ticket", system: "hsems", kind: "fix", deliveredOn: "2026-11-10", ticketRefs: ["#50"], requestedBy: "Operation",
    title: "PPE inspection checklist saves again",
    summary: "Saving a PPE inspection checklist failed. It saves correctly now.",
    benefit: "Site inspections are recorded on the day instead of on paper.",
  },
  {
    sourceKey: "story:odos-offer-letter-ref", source: "ticket", system: "odos", kind: "improvement", deliveredOn: "2026-11-13", ticketRefs: ["#56", "#57"], requestedBy: "HR",
    title: "Our Ref and Date on contract letters",
    summary: "The Independent Contractor contract letter has Our Ref and Date at the top, and HR can type the reference by hand for Fixed Manpower and Support Service contracts in the Offer Letter Register.",
    benefit: "Every contract issued carries the reference HR uses to track it.",
  },
  {
    sourceKey: "ticket:60", source: "ticket", system: "los", kind: "improvement", deliveredOn: "2026-11-16", ticketRefs: ["#60"], requestedBy: "HR",
    title: "HRMS card on the portal shows the real dashboard",
    summary: "The HRMS card on Lenog Portal now shows a complete view of the HRMS dashboard instead of blank sections.",
    benefit: "Staff get a true picture of HRMS before they open it, like the other systems.",
  },
  {
    sourceKey: "story:hsems-nov-manpower", source: "ticket", system: "hsems", kind: "improvement", deliveredOn: "2026-11-23", ticketRefs: ["#54", "#55"], requestedBy: "Operation",
    title: "Fewer forced fields in HSE manpower records",
    summary: "Toolbox meetings can record Lenog Staff, Client or Visitor as the manpower type. In Manpower Entry Monitoring, competency dates and the CIDB and OGSP fields are optional, and extra competencies can be added by name and date.",
    benefit: "Records match real site situations, and staff no longer invent dates to get past a required field.",
  },
  {
    sourceKey: "ticket:58", source: "ticket", system: "ticketing", kind: "new", deliveredOn: "2026-11-23", ticketRefs: ["#58"], requestedBy: "Project",
    title: "Tickets go to the right system's focal person",
    summary: "When submitting a ticket, staff choose the affected system, and the ticket goes to that system's focal person.",
    benefit: "Requests reach the person who can fix them straight away instead of waiting to be sorted.",
  },
  {
    sourceKey: "ticket:59", source: "ticket", system: "hrms", kind: "new", deliveredOn: "2026-11-23", ticketRefs: ["#59"], requestedBy: "HR",
    title: "Organisation chart in HRMS",
    summary: "A new Organisation Chart section is built from the employee database and updates itself when positions or reporting lines change.",
    benefit: "Everyone sees an up to date structure without anyone redrawing the chart by hand.",
  },
  {
    sourceKey: "ticket:61", source: "ticket", system: "hrms", kind: "improvement", deliveredOn: "2026-11-23", ticketRefs: ["#61"], requestedBy: "HR",
    title: "Open filter on the hiring pipeline table",
    summary: "The hiring pipeline table on the HRMS dashboard has a quick Open filter.",
    benefit: "HR checks open positions from the dashboard without going into the recruitment module.",
  },

  /* ---------- December 2026: development project ---------- */
  {
    sourceKey: "story:ticket-intake", source: "project", system: "ticketing", kind: "new", deliveredOn: "2026-12-01",
    title: "Development requests are picked up every hour",
    summary: "Tickets for bug fixes and improvements are now read automatically every hour by the development assistant, which plans the work, builds it for approval and writes a report back on the ticket when it is done.",
    benefit: "Requests start moving within the hour instead of waiting in a queue, and requesters see what was changed on their own ticket.",
  },
  {
    sourceKey: "ticket:73", source: "ticket", system: "tms", kind: "new", deliveredOn: "2026-12-01", ticketRefs: ["#73"], requestedBy: "Sales",
    title: "Daily reminder of overdue and nearly due tasks",
    summary: "After signing in, each person sees a popup once a day listing the tasks they are in charge of that are overdue or due within 3 days, each linking straight to the task.",
    benefit: "Deadlines are seen before they are missed, without anyone chasing.",
  },
  {
    sourceKey: "story:los-tms-tasks", source: "project", system: "los", kind: "new", deliveredOn: "2026-12-02",
    title: "My TMS tasks on the portal home page",
    summary: "The portal home page shows each person's open TMS tasks, overdue first, and each task opens in TMS with one click.",
    benefit: "Staff see what needs their attention the moment they sign in, without opening TMS first.",
  },
  {
    sourceKey: "pr:los:5", source: "project", system: "los", kind: "improvement", deliveredOn: "2026-12-02",
    title: "Faster sign in pages and a lighter shared chat",
    summary: "The sign in pages load less code, the shared chat only fetches new messages, and the login tracker counts days in Malaysia time.",
    benefit: "The portal opens faster, uses less data, and usage figures land on the right day.",
  },
  {
    sourceKey: "story:hrms-dec-dates-speed", source: "project", system: "hrms", kind: "fix", deliveredOn: "2026-12-02",
    title: "Correct dates before 8 AM and a faster HRMS",
    summary: "HRMS treated today as yesterday between midnight and 8 AM, and Excel imports saved every date one day early. Both are fixed, and the dashboard and each page check now load faster.",
    benefit: "Records carry the right date whenever they are entered, and pages respond more quickly.",
  },
  {
    sourceKey: "story:crms-dec-startup", source: "project", system: "crms", kind: "fix", deliveredOn: "2026-12-02",
    title: "CRM starts reliably and answers faster",
    summary: "Fixed a start up problem that kept the live CRM restarting after the SWEC list was added, compressed responses, and made reading data faster.",
    benefit: "Sales can rely on the CRM being up, and pages load more quickly.",
  },
  {
    sourceKey: "story:odos-dec-uploads", source: "project", system: "odos", kind: "fix", deliveredOn: "2026-12-02",
    title: "Uploaded files are kept safe in the Operations System",
    summary: "Uploads now go to permanent storage instead of the server disk that every update wiped. File names with special characters stay readable, and unsafe file types are downloaded instead of opened.",
    benefit: "Contract attachments and signatures no longer disappear after an update, and opening a file is safe.",
  },
  {
    sourceKey: "pr:os:6", source: "project", system: "odos", kind: "improvement", deliveredOn: "2026-12-02",
    title: "Manpower Supply login retired",
    summary: "The separate Manpower Supply login and the pages that depended on it were removed, and the staff sign in opens directly.",
    benefit: "A simpler system with one way in and less to maintain.",
  },
  {
    sourceKey: "pr:tms:4", source: "project", system: "tms", kind: "fix", deliveredOn: "2026-12-02",
    title: "Safer roles and restorable task deletes in TMS",
    summary: "Roles and permissions are now checked on the server so nobody can raise their own access, and deleted tasks can be restored. Three other bugs were fixed at the same time.",
    benefit: "Access stays under control, and a task deleted by mistake is no longer lost.",
  },
  {
    sourceKey: "story:odos-ocr-timesheets", source: "project", system: "odos", kind: "improvement", deliveredOn: "2026-12-08",
    title: "Timesheet OCR reads each day correctly and applies the agreed hour rules",
    summary: "Scanned timesheets are read in close up strips so rows no longer slip a day, likely misreads are flagged, and hours are worked out from Time In and Time Out with the agreed lunch, day and overtime rules.",
    benefit: "Manpower Control Sheet figures match the paper timesheet, with far less manual correction.",
  },
  {
    sourceKey: "pr:os:13", source: "project", system: "odos", kind: "new", deliveredOn: "2026-12-08", ticketRefs: ["#51"],
    title: "Payroll Summary imports from Excel",
    summary: "Payroll Summary has an Import from Excel button that reads the workbook by column name and shows a review screen, including totals that do not match, before anything is saved.",
    benefit: "Monthly payroll figures go in quickly and accurately instead of being typed row by row.",
  },
  {
    sourceKey: "story:hsems-dec-dates-speed", source: "project", system: "hsems", kind: "fix", deliveredOn: "2026-12-08",
    title: "Correct dates before 8 AM and a faster HSE dashboard",
    summary: "Dates defaulted to the previous day before 8 AM and some imports shifted dates back a day. Both are fixed, and the HSE dashboard now loads its figures in parallel.",
    benefit: "Toolbox, PPE, waste and UAUC records carry the right date, and the dashboard opens faster.",
  },
  {
    sourceKey: "story:odos-invoice-text", source: "project", system: "odos", kind: "improvement", deliveredOn: "2026-12-10",
    title: "Larger text on contract invoices",
    summary: "Text on the SRF invoice is one size larger, while rows and page breaks stay where they were.",
    benefit: "Invoices are easier to read on paper and on screen.",
  },
  {
    sourceKey: "pr:admin-system:1", source: "project", system: "admin-system", kind: "new", deliveredOn: "2026-12-10",
    title: "Admin System launched for general and company document requests",
    summary: "Staff raise General and Company Document requests in the new Admin System, see their place in line and track progress. The Admin team works from one queue and releases documents from the Document Library.",
    benefit: "Admin requests are no longer lost in chats and emails, and everyone can see where their request stands.",
  },
  {
    sourceKey: "pr:admin-system:4", source: "project", system: "admin-system", kind: "new", deliveredOn: "2026-12-10",
    title: "Ticketing moved into the Admin System",
    summary: "The Ticket System became the Ticketing module of the Admin System with every past ticket kept. Deadlines count working days and pause while a ticket waits on someone, and similar tickets are suggested while typing.",
    benefit: "One place for requests, fairer deadlines, and fewer duplicate tickets.",
  },
  {
    sourceKey: "pr:admin-system:5", source: "project", system: "admin-system", kind: "new", deliveredOn: "2026-12-10",
    title: "Ticket reminders, escalation and document expiry alerts",
    summary: "Tickets that are not picked up, near due or overdue send reminders and escalate to backup focal people. Company documents raise a renewal request 60 days before they expire, and the home page shows a card for each module with live counts.",
    benefit: "Fewer tickets slip through, and company documents are renewed before they lapse.",
  },
  {
    sourceKey: "story:tutorials", source: "project", system: "all", kind: "new", deliveredOn: "2026-12-11",
    title: "Hands on tutorials in every system",
    summary: "A Tutorial button in Lenog Portal, the Operations System, HRMS, HSE MS, CRM, FMS, TMS and the Admin System opens guided lessons on the real screens with practice data. Every step is checked, hints are given, and nothing is saved. English and Bahasa Melayu.",
    benefit: "New staff learn each system by doing, at their own pace, without risk to real records.",
  },
  {
    sourceKey: "pr:admin-system:6", source: "project", system: "admin-system", kind: "new", deliveredOn: "2026-12-11",
    title: "AI help when raising and handling tickets",
    summary: "AI suggests the system, category, priority and a clearer title when a ticket is raised, summarises a ticket for the handler and drafts the resolution note. Names and contact details are masked before anything is sent, and AI never changes a ticket by itself.",
    benefit: "Tickets are routed correctly the first time, and handlers spend less time reading and writing.",
  },
  {
    sourceKey: "story:capa-module", source: "project", system: "admin-system", kind: "new", deliveredOn: "2026-12-11", ticketRefs: ["#2"],
    title: "CAPA module with the approved flow",
    summary: "CAPA moved into the Admin System: raise, screen, plan with root cause, complete actions with evidence, verify independently and check effectiveness. The official report is issued at closing, and earlier CAPA records were brought across.",
    benefit: "Every corrective action has an owner, evidence and an independent check, and the ISO report is produced automatically.",
  },
  {
    sourceKey: "story:sop-module", source: "project", system: "admin-system", kind: "new", deliveredOn: "2026-12-11",
    title: "SOP module with its own flowchart editor",
    summary: "The SOP system moved into the Admin System with the full Operating Procedure Register, department numbering, a built in flowchart editor, review and approval with separation of duties, Visio import and an AI review.",
    benefit: "Procedures are drawn, approved and found in one place, and approved versions cannot be changed by accident.",
  },
  {
    sourceKey: "story:hrms-termination", source: "project", system: "hrms", kind: "new", deliveredOn: "2026-12-14",
    title: "Terminate external manpower instead of deleting them",
    summary: "HR records a last working day and reason for leavers, one at a time or in bulk, with undo and rehire. The Operations System keeps leavers in each month up to their leaving month.",
    benefit: "Leaver history is kept for attrition reports, and payroll and PO tracking drop people from the right month.",
  },
  {
    sourceKey: "story:hrms-org-chart", source: "project", system: "hrms", kind: "improvement", deliveredOn: "2026-12-15", ticketRefs: ["#59"],
    title: "Organisation chart by grade, with every active employee",
    summary: "The chart now lays people out by grade, shows every active employee, keeps each department under its own C level, expands any card's direct reports, and exports as one sharp landscape PDF page.",
    benefit: "A complete, readable chart that HR can keep accurate and share without redrawing it.",
  },
  {
    sourceKey: "story:icp-payroll-srf", source: "project", system: "hrms", kind: "new", deliveredOn: "2026-12-15", ticketRefs: ["#48"],
    title: "Independent contractor payroll linked to Contract Management SRFs",
    summary: "New payroll in HRMS starts by picking the SRF, warns about a second payment on the same SRF, and sends the payroll cost to the Operations System, where each SRF shows its contractor cost and margin.",
    benefit: "Contractor cost and margin per SRF are visible without manual matching, and double payments are caught.",
  },
  {
    sourceKey: "story:odos-uom-editable", source: "project", system: "odos", kind: "improvement", deliveredOn: "2026-12-15",
    title: "Edit the unit of measure on quotation lines",
    summary: "The UOM column in quotation and invoice line items can be edited in place, like quantity and duration.",
    benefit: "Quotations print the right unit without asking for a fix.",
  },
  {
    sourceKey: "pr:crms:8", source: "project", system: "crms", kind: "fix", deliveredOn: "2026-12-15",
    title: "CRM no longer shows temporarily unavailable overnight",
    summary: "The live CRM kept restarting and showed a temporarily unavailable message for hours. Start up now works with the way the hosting pauses idle servers.",
    benefit: "The CRM is available when sales staff sign in, including first thing in the morning.",
  },
  {
    sourceKey: "story:ecs-payroll", source: "project", system: "hrms", kind: "new", deliveredOn: "2026-12-16", ticketRefs: ["#63"],
    title: "ECS payroll review and approval flowing into Operations",
    summary: "HR uploads the monthly ECS payroll report, the system checks every total, and it goes through review and approval by three different people with a signed PDF. Approved payroll lands in the Operations System Payroll Summary on the right contract, even when one ECS contract feeds several.",
    benefit: "Follows the ECS payroll SOP end to end, removes the manual upload into Operations, and every figure is checked and approved once.",
  },
  {
    sourceKey: "pr:os:24", source: "project", system: "odos", kind: "improvement", deliveredOn: "2026-12-16",
    title: "Realistic PO projection on the Commercial Summary",
    summary: "The projected PO line now uses the average of the last 6 full months, shows an 80 percent range that widens over time, and stops at the contracts' total value.",
    benefit: "Management gets a forecast that reflects recent performance and contract limits instead of a straight line.",
  },
  {
    sourceKey: "pr:os:23", source: "project", system: "odos", kind: "improvement", deliveredOn: "2026-12-16",
    title: "Pending SC table fills the screen",
    summary: "The Pending Service Confirmation table grows to the bottom of the window instead of stopping at a fixed height.",
    benefit: "More pending confirmations are visible at once on large screens.",
  },
];
