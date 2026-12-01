import {
  statuses,
  done,
  day,
  parseDay,
  uid,
  planFor,
  eventsFor,
} from "./model.js";
import { icon } from "./icons.js";
const $ = (s) => document.querySelector(s),
  root = $("#app"),
  dlg = $("#dialog");
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (x) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        x
      ],
  );
const I = icon,
  act = (a, body, cls = "", extra = "") =>
    '<button type="button" class="' +
    cls +
    '" data-a="' +
    esc(a) +
    '" ' +
    extra +
    ">" +
    body +
    "</button>",
  button = (a, label, ic, primary = false) =>
    act(
      a,
      (ic ? I(ic, 15) : "") + esc(label),
      "btn" + (primary ? " primary" : ""),
    ),
  ib = (a, ic, label) =>
    act(
      a,
      I(ic),
      "iconbtn",
      'aria-label="' + esc(label) + '" title="' + esc(label) + '"',
    ),
  tag = (c) =>
    c
      ? '<span class="tag ' + color(c.color) + '">' + esc(c.title) + "</span>"
      : "",
  color = (x) =>
    ["green", "purple", "blue", "orange", "pink"].includes(x) ? x : "green";
let S,
  revision = 0,
  owner = "",
  dirty = false,
  syncing = false,
  conflicted = false,
  screen = decodeURIComponent(location.hash.slice(1)) || "Dashboard",
  collapsed = false,
  mobile = false,
  taskTab = "Upcoming",
  filter = "",
  view = "List",
  order = "Due date",
  weekStart = day(1 - (new Date().getDay() || 7)),
  selectedDay = "",
  calDate = day(),
  calView = "Month",
  calClass = "",
  calKind = "",
  imports = [],
  feedItems = [],
  bulk = false,
  selected = new Set(),
  timer = null,
  undoFn = null,
  toastId;
const navs = [
  ["Dashboard", "dashboard"],
  ["Assignments", "assignments"],
  ["Projects", "projects"],
  ["Calendar", "calendar"],
  ["Study planner", "planner"],
  ["Focus mode", "focus"],
  ["Analytics", "analytics"],
  ["Grades", "grades"],
];
const cby = (id) => S.classes.find((c) => c.id === id),
  taskby = (id) => S.tasks.find((t) => t.id === id),
  fmt = (d, opt = { month: "short", day: "numeric" }) =>
    d ? parseDay(d).toLocaleDateString("en-US", opt) : "No date",
  due = (d) => (d === day() ? "Today" : d === day(1) ? "Tomorrow" : fmt(d)),
  cldot = (c) => '<i class="classdot ' + color(c?.color) + '"></i>',
  pct = (p) =>
    p.steps?.length
      ? Math.round(
          (p.steps.filter((x) => x.done).length / p.steps.length) * 100,
        )
      : 0,
  empty = (s) => '<div class="empty">' + esc(s) + "</div>",
  active = () => S.tasks.filter((t) => !done(t) && !t.archived),
  duration = (m) =>
    m >= 60
      ? Math.floor(m / 60) + "h" + (m % 60 ? " " + (m % 60) + "m" : "")
      : m + "m";
async function request(path, method = "GET", body) {
  const r = await fetch("/api/" + path, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = await r.json();
  if (!r.ok)
    throw Object.assign(Error(j.error || "Request failed"), {
      status: r.status,
    });
  return j;
}
function cache() {
  try {
    localStorage.setItem(
      "pixile.workspace",
      JSON.stringify({ data: S, owner, revision, dirty }),
    );
    if (timer)
      localStorage.setItem("pixile.timer." + owner, JSON.stringify(timer));
    else localStorage.removeItem("pixile.timer." + owner);
  } catch {
    toast("Device storage is full. Keep this page open until changes sync.");
  }
}
function save() {
  dirty = true;
  cache();
  render();
  void sync();
}
async function sync() {
  if (syncing || !dirty || conflicted || !navigator.onLine) return;
  syncing = true;
  const snapshot = JSON.stringify(S);
  try {
    const r = await request("state", "PUT", {
      revision,
      data: JSON.parse(snapshot),
    });
    revision = r.revision;
    dirty = JSON.stringify(S) !== snapshot;
    cache();
  } catch (e) {
    if (e.status === 409) {
      conflicted = true;
      modal(
        "Resolve workspace conflict",
        '<p>Another device saved changes. Choose which version to keep. You can export your local copy first.</p><div class="footer">' +
          button("export", "Export local copy") +
          button("remote", "Use server version") +
          button("local", "Keep local version", null, true) +
          "</div>",
      );
    } else
      toast(navigator.onLine ? e.message : "Changes saved on this device.");
    return;
  } finally {
    syncing = false;
  }
  if (dirty) void sync();
}
async function init() {
  let cached;
  try {
    cached = JSON.parse(localStorage.getItem("pixile.workspace"));
  } catch {}
  try {
    const r = await request("state");
    owner = r.identity;
    if (cached?.owner === owner && cached.dirty) {
      S = cached.data;
      revision = cached.revision;
      dirty = true;
    } else {
      S = r.data;
      revision = r.revision;
    }
  } catch (e) {
    if(e.status===401){root.innerHTML='<section class="card" style="max-width:420px;margin:12vh auto"><h1>Pixile Study</h1><p class="subline">Sign in to open your study workspace.</p><a class="btn primary" href="https://study.pixile.co/auth/pixile/start?return_to='+encodeURIComponent(location.pathname+location.search+location.hash)+'">Sign in with Pixile Account</a></section>';return}
    if (!cached || e.status) {
      root.innerHTML =
        empty(e.message) +
        '<div class="row">' +
        button("retry", "Try again") +
        "</div>";
      return;
    }
    S = cached.data;
    owner = cached.owner;
    revision = cached.revision;
    dirty = cached.dirty;
  }
  try {
    timer = JSON.parse(localStorage.getItem("pixile.timer." + owner));
  } catch {}
  cache();
  render();
  void sync();
  loadImports();
  if ("serviceWorker" in navigator)
    navigator.serviceWorker.register("/sw.js").catch(() => {});
}
async function loadImports() {
  try {
    imports = await request("imports");
    for (const feed of imports)
      for (const e of feed.events)
        if (e.instant) {
          const when = new Date(e.instant);
          e.date = day(0, when);
          e.time =
            String(when.getHours()).padStart(2, "0") +
            ":" +
            String(when.getMinutes()).padStart(2, "0");
        }
    if (screen === "Calendar") render();
  } catch {}
}
function toast(s, undo) {
  clearTimeout(toastId);
  undoFn = undo;
  $("#toast").innerHTML = esc(s) + (undo ? act("undo", "Undo") : "");
  $("#toast").className = "show";
  toastId = setTimeout(() => ($("#toast").className = ""), 4500);
}
function modal(title, body) {
  dlg.innerHTML =
    '<div class="modalhead"><h2>' +
    esc(title) +
    "</h2>" +
    ib("close", "x", "Close") +
    '</div><div class="modalbody">' +
    body +
    "</div>";
  if (!dlg.open) dlg.showModal();
  dlg.querySelector("[autofocus]")?.focus();
}
function go(v) {
  screen = v;
  mobile = false;
  location.hash = encodeURIComponent(v);
  if (dlg.open) dlg.close();
  render();
  window.scrollTo(0, 0);
  if (v === "Calendar") loadImports();
}
window.addEventListener("hashchange", () => {
  screen = decodeURIComponent(location.hash.slice(1)) || "Dashboard";
  render();
});
function theme() {
  document.documentElement.dataset.theme =
    S.settings.theme === "Dark" ||
    (S.settings.theme === "System" &&
      matchMedia("(prefers-color-scheme:dark)").matches)
      ? "dark"
      : "light";
}
matchMedia("(prefers-color-scheme:dark)").addEventListener(
  "change",
  () => S && theme(),
);
function render() {
  if (!S) return;
  theme();
  let classPage = screen.startsWith("class/"),
    title = classPage ? cby(screen.slice(6))?.title || "Classes" : screen;
  document.title = title + " · Pixile Study";
  const nav = (n, i) =>
    act(
      "go:" + n,
      I(i) + '<span class="label">' + n + "</span>",
      "nav " + (screen === n ? "active" : ""),
      'title="' + n + '"',
    );
  root.innerHTML =
    '<div class="shell ' +
    (collapsed ? "collapsed" : "") +
    '"><button class="mobileveil ' +
    (mobile ? "open" : "") +
    '" data-a="rail" aria-label="Close navigation"></button><aside class="rail ' +
    (mobile ? "open" : "") +
    '"><div class="brand"><img src="/icon.svg" alt=""><span>Pixile Study</span></div><div class="sectionlabel">Workspace</div>' +
    navs
      .slice(0, 4)
      .map((x) => nav(...x))
      .join("") +
    '<div class="sectionlabel">Study tools</div>' +
    navs
      .slice(4)
      .filter((x) => x[0] !== "Grades" || S.settings.grades)
      .map((x) => nav(...x))
      .join("") +
    '<div class="sectionlabel">My classes ' +
    ib("new:classes", "plus", "Add class") +
    "</div>" +
    S.classes
      .map((c) =>
        act(
          "go:class/" + c.id,
          cldot(c) + '<span class="label">' + esc(c.title) + "</span>",
          "nav classnav " + (screen === "class/" + c.id ? "active" : ""),
        ),
      )
      .join("") +
    '<div class="railfooter">' +
    (S.welcome
      ? act(
          "onboard",
          I("user") + "<span class=label>Set up workspace</span>",
          "nav",
        )
      : "") +
    nav("Settings", "settings") +
    act(
      "profile",
      '<span class="avatar">' +
        esc(S.name[0]?.toUpperCase() || "S") +
        "</span><div><b>" +
        esc(S.name) +
        "</b><small>Student workspace</small></div>" +
        I("down", 13),
      "profile",
    ) +
    '</div></aside><main class="main"><header class="topbar">' +
    ib("rail", "panel", "Toggle navigation") +
    '<span class="muted">Workspace</span><span class="sep">/</span><b>' +
    esc(title) +
    '</b><span class="grow"></span>' +
    act(
      "search",
      I("search", 16) + '<span>Search</span><kbd class="key">⌘ K</kbd>',
      "search",
    ) +
    ib("notifications", "bell", "Upcoming reminders") +
    '</header><div class="content"><div class="pagehead"><h1>' +
    esc(title) +
    '</h1><div class="actions">' +
    (screen === "Dashboard"
      ? act(
          "customize",
          I("settings", 15) + '<span class="customtext">Customize</span>',
          "btn",
        )
      : "") +
    button("quick", "Quick add", "plus", true) +
    "</div></div>" +
    page() +
    "</div></main></div>";
  tick();
}
function page() {
  if (screen === "Dashboard") return dashboard();
  if (screen === "Assignments") return assignments();
  if (screen === "Projects") return projects();
  if (screen.startsWith("class/")) return classDetail(screen.slice(6));
  if (screen === "Calendar") return calendarPage();
  if (screen === "Study planner") return planner();
  if (screen === "Focus mode") return focusPage();
  if (screen === "Analytics") return analytics();
  if (screen === "Grades" && S.settings.grades) return grades();
  if (screen === "Settings") return settings();
  return empty("This view is unavailable.");
}
function stat(n, label, ic, col, action) {
  return act(
    action,
    '<span class="tile ' +
      col +
      '">' +
      I(ic, 20) +
      "</span><div><strong>" +
      esc(n) +
      "</strong><small>" +
      label +
      "</small></div>",
    "stat",
  );
}
function head(title, right = "") {
  return '<div class="cardhead"><h2>' + title + "</h2>" + right + "</div>";
}
function taskRows(tasks, limit = Infinity) {
  return (
    tasks
      .slice(0, limit)
      .map((t) => {
        let c = cby(t.classId);
        return (
          '<div class="taskrow">' +
          act(
            (bulk ? "sel:" : "check:") + t.id,
            (bulk ? selected.has(t.id) : done(t)) ? I("check", 13) : "",
            "check " + ((bulk ? selected.has(t.id) : done(t)) ? "checked" : ""),
            'aria-label="' +
              esc((bulk ? "Select " : "Toggle completion of ") + t.title) +
              '"',
          ) +
          act(
            "edit:tasks:" + t.id,
            "<b>" +
              esc(t.title) +
              '</b><span class="taskmeta">' +
              tag(c) +
              (t.estimate
                ? '<span class="row" style="gap:3px">' +
                  I("clock", 11) +
                  esc(t.estimate) +
                  " min</span>"
                : "") +
              "</span>",
            "taskbody",
          ) +
          '<span class="due ' +
          (t.date <= day() && !done(t) ? "today" : "") +
          '">' +
          esc(t.date < day() && !done(t) ? "Overdue" : due(t.date)) +
          "</span></div>"
        );
      })
      .join("") || empty("You’re all caught up!")
  );
}
function week() {
  return (
    '<section class="card">' +
    head(
      "Week at a glance",
      '<div class="row"><small>' +
        fmt(weekStart) +
        " – " +
        fmt(day(6, parseDay(weekStart))) +
        "</small>" +
        act("week:-7", "‹", "iconbtn", 'aria-label="Previous week"') +
        act("week:7", "›", "iconbtn", 'aria-label="Next week"') +
        "</div>",
    ) +
    '<div class="week">' +
    Array.from({ length: 7 }, (_, i) => {
      let d = day(i, parseDay(weekStart));
      return act(
        "pickday:" + d,
        "<span>" +
          fmt(d, { weekday: "short" }) +
          "</span><strong>" +
          parseDay(d).getDate() +
          '</strong><span class="dots">' +
          [
            ...new Set(
              eventsFor(S)
                .filter((e) => e.date === d)
                .map((e) => e.classId),
            ),
          ]
            .slice(0, 4)
            .map((id) => cldot(cby(id)))
            .join("") +
          "</span>",
        d === (selectedDay || day()) ? "chosen" : "",
      );
    }).join("") +
    "</div></section>"
  );
}
function assignmentWidget() {
  const tabs = ["Upcoming", "Today", "Completed"];
  let list = (taskTab === "Completed" ? S.tasks.filter(done) : active())
    .filter(
      (x) =>
        !x.archived &&
        (selectedDay
          ? x.date === selectedDay
          : taskTab === "Today"
            ? x.date === day()
            : true),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    '<section class="card">' +
    head(
      "Assignments",
      act("go:Assignments", "View all " + I("chevron", 13), "linkbtn"),
    ) +
    '<div class="chips" style="margin-bottom:10px">' +
    tabs
      .map((t) => act("tab:" + t, t, "chip " + (taskTab === t ? "active" : "")))
      .join("") +
    (selectedDay
      ? act("clearDay", esc(fmt(selectedDay)) + " ×", "chip active")
      : "") +
    "</div>" +
    taskRows(list, 4) +
    "</section>"
  );
}
function focusCard() {
  return (
    '<section class="card focuscard">' +
    head("Focus timer", I("focus", 18)) +
    '<div class="focusmain"><div><div class="eyebrow">' +
    (timer?.mode === "Break" ? "Break time" : "Pomodoro") +
    '</div><div class="timer" data-timer>' +
    S.settings.study +
    ':00</div></div><img class="tomato" src="/art/focus-tomato.png" alt="Pixel art tomato timer"></div>' +
    button(
      timer ? "go:Focus mode" : "startFocus",
      timer ? "Open focus session" : "Start focus session",
      "play",
      true,
    ) +
    "</section>"
  );
}
function schedule() {
  let classes = S.classes
    .filter((c) =>
      (c.days || "1,2,3,4,5").split(",").includes(String(new Date().getDay())),
    )
    .sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  return (
    '<section class="card">' +
    head(
      "Today’s schedule",
      act(
        "go:Calendar",
        I("calendar", 17),
        "iconbtn",
        'aria-label="Open calendar"',
      ),
    ) +
    (classes
      .map((c) =>
        act(
          "go:class/" + c.id,
          '<span class="tile ' +
            color(c.color) +
            '">' +
            I(c.icon, 16) +
            "</span><span><b>" +
            esc(c.title) +
            "</b><small>Room " +
            esc(c.room || "—") +
            "</small></span><time>" +
            esc(timeString(c.time)) +
            "</time>",
          "scheduleitem",
        ),
      )
      .join("") || empty("No classes scheduled today.")) +
    "</section>"
  );
}
function timeString(t) {
  if (!t) return "";
  let [h, m] = t.split(":");
  return (+h % 12 || 12) + ":" + m + " " + (+h >= 12 ? "PM" : "AM");
}
function dashboard() {
  let a = active(),
    today = a.filter((t) => t.date === day()).length,
    weekTasks = S.tasks.filter(
      (x) => x.date >= weekStart && x.date <= day(6, parseDay(weekStart)),
    ),
    ex = a.filter((t) => ["Exam", "Quiz"].includes(t.type) && t.date >= day());
  let ws = S.settings.widgets || [],
    fn = {
      week,
      assign: assignmentWidget,
      focus: focusCard,
      schedule,
      projects: () =>
        '<section class="card">' +
        head(
          "Active projects",
          act("go:Projects", "View all " + I("chevron", 13), "linkbtn"),
        ) +
        projectRows(S.projects.filter((p) => pct(p) < 100)) +
        "</section>",
      progress: () =>
        '<section class="card">' +
        head("Weekly progress") +
        "<p>" +
        weekTasks.filter(done).length +
        " of " +
        weekTasks.length +
        " assignments completed</p></section>",
      deadlines: () =>
        '<section class="card">' +
        head("Academic countdowns") +
        ex
          .map((t) =>
            act(
              "edit:tasks:" + t.id,
              esc(t.title) +
                " · " +
                Math.round((parseDay(t.date) - parseDay(day())) / 86400000) +
                " days",
              "scheduleitem",
            ),
          )
          .join("") +
        "</section>",
      workload: () =>
        '<section class="card">' +
        head("Daily workload") +
        duration(
          a
            .filter((t) => t.date === day())
            .reduce((n, t) => n + (+t.estimate || 0), 0),
        ) +
        " estimated today · " +
        a.filter((t) => t.date < day()).length +
        " overdue · " +
        a.filter((t) => t.date === day(1)).length +
        " due tomorrow</section>",
    };
  let left = ws.filter(
      (k) => !["focus", "schedule", "deadlines"].includes(k) && fn[k],
    ),
    right = ws.filter(
      (k) => ["focus", "schedule", "deadlines"].includes(k) && fn[k],
    );
  let hr = new Date().getHours();
  return (
    '<div class="hero"><div class="eyebrow">' +
    I("sun", 14) +
    esc(fmt(day(), { weekday: "long", month: "long", day: "numeric" })) +
    "</div><h2>Good " +
    (hr < 12 ? "morning" : hr < 18 ? "afternoon" : "evening") +
    ", " +
    esc(S.name.split(" ")[0]) +
    ".</h2><p>" +
    (today
      ? "You have <b>" +
        today +
        " assignment" +
        (today === 1 ? "" : "s") +
        "</b> due today."
      : "You’re all caught up for today!") +
    '</p></div><div class="stats">' +
    stat(today, "Due today", "assignments", "orange", "todayList") +
    stat(
      a.filter((t) => t.date >= day() && t.date <= day(6)).length,
      "Due this week",
      "calendar",
      "green",
      "weekList",
    ) +
    stat(ex.length, "Upcoming exams", "book", "purple", "examsList") +
    stat(
      S.tasks.filter(done).length,
      "Completed",
      "checkcircle",
      "blue",
      "doneList",
    ) +
    '</div><div class="dashgrid ' +
    (!right.length || !left.length ? "single" : "") +
    '">' +
    (left.length
      ? '<div class="stack">' + left.map((k) => fn[k]()).join("") + "</div>"
      : "") +
    (right.length
      ? '<div class="stack">' + right.map((k) => fn[k]()).join("") + "</div>"
      : "") +
    "</div>"
  );
}
function select(name, options, value) {
  return (
    '<select aria-label="' +
    esc(name) +
    '" data-control="' +
    esc(name) +
    '">' +
    options
      .map((x) => {
        let [v, l] = Array.isArray(x) ? x : [x, x];
        return (
          '<option value="' +
          esc(v) +
          '" ' +
          (v === value ? "selected" : "") +
          ">" +
          esc(l) +
          "</option>"
        );
      })
      .join("") +
    "</select>"
  );
}
function assignments() {
  let list = S.tasks
    .filter((t) => (filter === "Archived" ? t.archived : !t.archived))
    .filter(
      (t) =>
        !filter ||
        filter === "Archived" ||
        (filter === "Today"
          ? t.date === day() && !done(t)
          : filter === "This week"
            ? t.date >= day() && t.date <= day(6) && !done(t)
            : filter === "Exams"
              ? ["Quiz", "Exam"].includes(t.type)
              : filter === "Completed"
                ? done(t)
                : t.classId === filter),
    )
    .sort((a, b) =>
      order === "Title"
        ? a.title.localeCompare(b.title)
        : order === "Priority"
          ? ["High", "Medium", "Low"].indexOf(a.priority) -
            ["High", "Medium", "Low"].indexOf(b.priority)
          : a.date.localeCompare(b.date),
    );
  let controls =
    '<div class="toolbar">' +
    select("View", ["List", "Board", "Grouped", "Calendar"], view) +
    select(
      "Filter",
      [
        ["", "All assignments"],
        "Today",
        "This week",
        "Exams",
        "Completed",
        "Archived",
        ...S.classes.map((c) => [c.id, c.title]),
      ],
      filter,
    ) +
    select("Sort", ["Due date", "Priority", "Title"], order) +
    button("bulk", bulk ? "Cancel selection" : "Select multiple") +
    (bulk ? button("bulkEdit", "Edit selected (" + selected.size + ")") : "") +
    "</div>";
  if (view === "Calendar")
    return (
      controls + calendarGrid(list.map((t) => ({ ...t, kind: "Assignment" })))
    );
  return (
    controls +
    (view === "List"
      ? '<div class="card">' + taskRows(list) + "</div>"
      : '<div class="' +
        (view === "Board" ? "board" : "sectionStack") +
        '">' +
        (view === "Board" ? statuses : S.classes.map((c) => c.id))
          .map(
            (k) =>
              '<section class="card">' +
              head(esc(view === "Board" ? k : cby(k).title)) +
              taskRows(
                list.filter(
                  (t) => (view === "Board" ? t.status : t.classId) === k,
                ),
              ) +
              "</section>",
          )
          .join("") +
        "</div>")
  );
}
function projectRows(list) {
  return (
    list
      .map((p) =>
        act(
          "project:" + p.id,
          '<div class="between"><strong class="itemtitle">' +
            esc(p.title) +
            "</strong><small>" +
            pct(p) +
            '%</small></div><div class="meter"><i style="width:' +
            pct(p) +
            '%"></i></div><div class="taskmeta">' +
            tag(cby(p.classId)) +
            "<span>Due " +
            esc(fmt(p.date)) +
            "</span></div>",
          "taskbody",
          'style="display:block;width:100%;margin:10px 0"',
        ),
      )
      .join("") || empty("No active projects.")
  );
}
function projects() {
  return (
    '<div class="toolbar">' +
    button("new:projects", "New project", "plus", true) +
    button("templates", "Project templates", "projects") +
    '</div><div class="gridcards">' +
    (S.projects
      .map((p) => '<div class="card">' + projectRows([p]) + "</div>")
      .join("") || empty("Create a project to start planning milestones.")) +
    "</div>"
  );
}
function classDetail(id) {
  let c = cby(id);
  if (!c) return empty("Class unavailable.");
  let tasks = S.tasks.filter((t) => t.classId === id && !t.archived);
  return (
    '<div class="sectionStack"><section class="card">' +
    head(esc(c.title), button("edit:classes:" + id, "Edit class")) +
    '<div class="subline">' +
    [
      c.teacher,
      c.school,
      c.term,
      c.room && "Room " + c.room,
      timeString(c.time),
    ]
      .filter(Boolean)
      .map(esc)
      .join(" · ") +
    "</div><p>" +
    esc(c.notes) +
    "</p><small>" +
    tasks.filter(done).length +
    " of " +
    tasks.length +
    ' assignments completed</small></section><section class="card">' +
    head(
      "Assignments and exams",
      button("new:tasks", "Add assignment", "plus"),
    ) +
    taskRows(tasks) +
    '</section><section class="card">' +
    head("Projects") +
    projectRows(S.projects.filter((p) => p.classId === id)) +
    "</section></div>"
  );
}
function calendarPage() {
  return (
    '<div class="toolbar">' +
    select("Calendar view", ["Month", "Week", "Day", "Agenda"], calView) +
    select(
      "Calendar class",
      [["", "All classes"], ...S.classes.map((c) => [c.id, c.title])],
      calClass,
    ) +
    select(
      "Event type",
      [
        ["", "All categories"],
        "Assignment",
        "Exam",
        "Project",
        "Milestone",
        "Class",
        "Personal",
        "Academic break",
        "Imported",
      ],
      calKind,
    ) +
    button("feeds", "Calendar subscriptions", "link") +
    "</div>" +
    calendarGrid([
      ...eventsFor(S),
      ...imports.flatMap((r) =>
        r.events.map((e) => ({ ...e, id: r.id + "/" + e.id })),
      ),
    ])
  );
}
function calendarGrid(list) {
  let d = parseDay(calDate),
    month = calView === "Month",
    start = month ? new Date(d.getFullYear(), d.getMonth(), 1, 12) : d;
  let first =
      calView === "Day" ? day(0, d) : day(-((start.getDay() + 6) % 7), start),
    length = month
      ? Math.ceil(
          (((start.getDay() + 6) % 7) +
            new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) /
            7,
        ) * 7
      : calView === "Agenda"
        ? 30
        : calView === "Day"
          ? 1
          : 7;
  let days = Array.from({ length }, (_, i) => day(i, parseDay(first)));
  const rows = days.map((date) => {
    let events = list.filter((e) => e.date === date);
    if (screen === "Calendar")
      events.push(
        ...S.classes
          .filter((c) =>
            (c.days || "").split(",").includes(String(parseDay(date).getDay())),
          )
          .map((c) => ({ ...c, kind: "Class", classId: c.id, date })),
      );
    return {
      date,
      events: events.filter(
        (e) =>
          (!calClass || calClass === e.classId) &&
          (!calKind || calKind === e.kind),
      ),
    };
  });
  function eventBtn(e) {
    return act(
      "event:" +
        e.kind +
        ":" +
        (e.kind === "Milestone" ? e.id : e.parent || e.id),
      esc((e.time ? timeString(e.time) + " " : "") + e.title) +
        (e.readOnly ? " · read-only" : ""),
      "tag " + color(cby(e.classId)?.color),
      (!e.readOnly && e.kind !== "Class" ? 'draggable="true" ' : "") +
        'title="' +
        esc(e.title) +
        '"',
    );
  }
  return (
    '<section class="card">' +
    head(
      esc(fmt(calDate, { month: "long", year: "numeric" })),
      '<div class="row">' +
        act("calmove:-1", "‹", "btn", 'aria-label="Previous period"') +
        button("calnow", "Today") +
        act("calmove:1", "›", "btn", 'aria-label="Next period"') +
        "</div>",
    ) +
    (calView === "Agenda" || calView === "Day"
      ? rows
          .filter((r) => r.events.length)
          .map(
            (r) =>
              '<div class="taskrow"><b>' +
              fmt(r.date) +
              '</b><div class="chips">' +
              r.events.map(eventBtn).join("") +
              "</div></div>",
          )
          .join("") || empty("No events in this period.")
      : '<div class="calgrid">' +
        ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
          .map((x) => '<b class="calheader">' + x + "</b>")
          .join("") +
        rows
          .map(
            (r) =>
              '<div class="calday" data-date="' +
              r.date +
              '"><b>' +
              parseDay(r.date).getDate() +
              "</b>" +
              r.events.map(eventBtn).join("") +
              "</div>",
          )
          .join("") +
        "</div>") +
    "</section>"
  );
}
function planner() {
  let p = S.plan.length ? S.plan : planFor(S);
  let total = active()
    .filter((t) => t.date <= day())
    .reduce((n, t) => n + (+t.estimate || 25), 0);
  return (
    '<section class="card">' +
    head("Daily study plan", button("plan", "Generate plan", "planner", true)) +
    '<label class="row">Available study time <input type="number" min="5" max="1440" data-control="Available" value="' +
    S.settings.available +
    '" style="width:82px"> minutes</label>' +
    (total > S.settings.available
      ? '<p class="notice">Work due today exceeds your study time by ' +
        (total - S.settings.available) +
        " minutes.</p>"
      : "") +
    p
      .map(
        (t, i) =>
          '<div class="taskrow">' +
          act(
            "plancheck:" + i,
            t.complete ? I("check", 13) : "",
            "check " + (t.complete ? "checked" : ""),
            'aria-label="Mark study session complete"',
          ) +
          '<div class="grow"><b>' +
          esc(t.title) +
          '</b><div class="taskmeta">' +
          tag(cby(t.classId)) +
          '</div></div><input aria-label="Planned minutes" type="number" data-plan="' +
          i +
          '" min="1" max="1440" value="' +
          t.minutes +
          '" style="width:68px"><small>min</small>' +
          act("planup:" + i, "↑", "iconbtn", 'aria-label="Move session up"') +
          "</div>",
      )
      .join("") +
    "</section>"
  );
}
function focusPage() {
  let t = taskby(timer?.taskId || S.settings.focusTask);
  return (
    '<div class="dashgrid"><section class="card">' +
    head("Study session") +
    select(
      "Focus assignment",
      [["", "Unassigned session"], ...active().map((x) => [x.id, x.title])],
      t?.id || "",
    ) +
    '<div class="focusmain"><div><div class="eyebrow">' +
    esc(timer?.mode || "Pomodoro") +
    '</div><div data-timer class="timer"></div></div><img class="tomato" src="/art/focus-tomato.png" alt=""></div><div class="toolbar">' +
    button(
      timer ? "pause" : "startFocus",
      timer ? (timer.end ? "Pause" : "Resume") : "Start session",
      "play",
      true,
    ) +
    (timer
      ? button("finishFocus", "Finish session") +
        button("cancelFocus", "Cancel")
      : "") +
    button("break", "Start break") +
    '</div><div class="fields">' +
    field("Study minutes", "study", S.settings.study, "number") +
    field("Break minutes", "rest", S.settings.rest, "number") +
    '<label class="field wide">Session notes<textarea data-control="Session notes">' +
    esc(S.settings.sessionNotes || "") +
    "</textarea></label></div>" +
    (t ? "<h3>Subtasks</h3>" + stepsUI("tasks", t) : "") +
    '</section><section class="card">' +
    head("Session history") +
    (S.sessions
      .slice()
      .reverse()
      .map(
        (x) =>
          '<div class="scheduleitem"><div><b>' +
          esc(taskby(x.taskId)?.title || "Independent study") +
          "</b><small>" +
          esc(fmt(x.date)) +
          " · " +
          duration(x.minutes) +
          "</small><p>" +
          esc(x.notes) +
          "</p></div></div>",
      )
      .join("") || empty("Completed sessions appear here.")) +
    "</section></div>"
  );
}
function tick() {
  const left = timer
    ? timer.end
      ? Math.max(0, Math.ceil((timer.end - Date.now()) / 1000))
      : timer.left
    : S?.settings.study * 60;
  for (const el of document.querySelectorAll("[data-timer]"))
    el.textContent =
      String(Math.floor(left / 60)).padStart(2, "0") +
      ":" +
      String(left % 60).padStart(2, "0");
  if (timer?.end && left === 0) endTimer(true);
}
function endTimer(natural) {
  const t = timer;
  if (!t) return;
  let left = t.end
    ? Math.max(0, Math.ceil((t.end - Date.now()) / 1000))
    : t.left;
  let minutes = Math.round((t.total - left) / 60);
  timer = null;
  if (t.mode !== "Break") {
    S.sessions.push({
      id: uid(),
      date: day(),
      minutes,
      taskId: t.taskId,
      notes: S.settings.sessionNotes || "",
    });
    const task = taskby(t.taskId);
    if (task) task.actual = (+task.actual || 0) + minutes;
    S.settings.sessionNotes = "";
  }
  save();
  toast(natural ? "Timer complete." : "Session saved.");
}
setInterval(() => S && tick(), 500);
function overdueHistory() {
  return (
    '<section class="card">' +
    head("Overdue work this week") +
    Array.from({ length: 7 }, (_, i) => {
      const d = day(i - 6),
        n = S.tasks.filter(
          (t) =>
            !t.archived &&
            t.date < d &&
            (!t.completed || t.completed > d) &&
            (!t.assigned || t.assigned <= d),
        ).length;
      return (
        '<div class="scheduleitem"><b class="grow">' +
        fmt(d) +
        "</b><span>" +
        n +
        " overdue</span></div>"
      );
    }).join("") +
    "</section>"
  );
}
function analytics() {
  let tasks = S.tasks.filter((t) => !t.archived),
    completed = tasks.filter(done),
    rate = (n, d) => (d ? Math.round((n / d) * 100) + "%" : "—"),
    avg = completed.filter((t) => t.completed),
    days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return (
    '<div class="stats">' +
    stat(
      rate(completed.length, tasks.length),
      "Completion rate",
      "checkcircle",
      "green",
      "doneList",
    ) +
    stat(
      rate(avg.filter((t) => t.completed <= t.date).length, avg.length),
      "On time",
      "clock",
      "blue",
      "doneList",
    ) +
    stat(
      active().filter((t) => t.date < day()).length,
      "Currently overdue",
      "flag",
      "orange",
      "go:Assignments",
    ) +
    stat(
      S.sessions.reduce((n, x) => n + x.minutes, 0) + "m",
      "Study time",
      "focus",
      "purple",
      "go:Focus mode",
    ) +
    '</div><div class="gridcards"><section class="card">' +
    head("Study time by subject") +
    S.classes
      .map((c) => {
        let tasks = S.tasks.filter((t) => t.classId === c.id);
        return (
          '<div class="scheduleitem">' +
          cldot(c) +
          '<b class="grow">' +
          esc(c.title) +
          "</b><small>" +
          duration(tasks.reduce((n, t) => n + (+t.actual || 0), 0)) +
          " actual / " +
          duration(tasks.reduce((n, t) => n + (+t.estimate || 0), 0)) +
          " planned</small></div>"
        );
      })
      .join("") +
    '</section><section class="card">' +
    head("Seven-day workload") +
    Array.from(
      { length: 7 },
      (_, i) =>
        '<div class="scheduleitem"><b class="grow">' +
        fmt(day(i), { weekday: "long" }) +
        "</b>" +
        duration(
          active()
            .filter((t) => t.date === day(i))
            .reduce((n, t) => n + (+t.estimate || 0), 0),
        ) +
        "</div>",
    ).join("") +
    '</section><section class="card">' +
    head("Project completion") +
    projectRows(S.projects) +
    '</section><section class="card">' +
    head("Productive study days") +
    days
      .map((l, i) => ({
        l,
        m: S.sessions
          .filter((s) => parseDay(s.date).getDay() === i)
          .reduce((n, s) => n + s.minutes, 0),
      }))
      .sort((a, b) => b.m - a.m)
      .map(
        (d) =>
          '<div class="scheduleitem"><b class="grow">' +
          d.l +
          "</b>" +
          duration(d.m) +
          "</div>",
      )
      .join("") +
    "</section>" +
    overdueHistory() +
    "</div>"
  );
}
function gradeAverage(items) {
  let groups = new Map();
  for (let g of items) {
    let a = groups.get(g.category) || [0, 0, +g.weight || 1];
    a[0] += Number(g.points);
    a[1] += Number(g.possible);
    groups.set(g.category, a);
  }
  let weights = 0,
    total = 0;
  for (const [p, m, w] of groups.values())
    if (m) {
      total += (p / m) * w;
      weights += w;
    }
  return weights ? (total / weights) * 100 : null;
}
function termGrades() {
  const terms = [...new Set(S.classes.map((c) => c.term || "Unassigned term"))];
  return (
    '<section class="card">' +
    head("Semester averages") +
    terms
      .map((term) => {
        const av = S.classes
          .filter((c) => (c.term || "Unassigned term") === term)
          .map((c) => gradeAverage(S.grades.filter((g) => g.classId === c.id)))
          .filter((v) => v !== null);
        return (
          '<div class="scheduleitem"><b class="grow">' +
          esc(term) +
          "</b><span>" +
          (av.length
            ? (av.reduce((n, x) => n + x, 0) / av.length).toFixed(1) + "%"
            : "—") +
          "</span></div>"
        );
      })
      .join("") +
    "</section>"
  );
}
function grades() {
  let averages = S.classes
      .map((c) => gradeAverage(S.grades.filter((x) => x.classId === c.id)))
      .filter((x) => x !== null),
    scale = S.settings.scale || [90, 80, 70, 60],
    gpa = averages.length
      ? (
          averages.reduce(
            (n, x) => n + (4 - scale.filter((v) => x < v).length),
            0,
          ) / averages.length
        ).toFixed(2)
      : "—";
  return (
    '<div class="toolbar">' +
    button("new:grades", "Add grade", "plus", true) +
    button("calculator", "Grade calculators") +
    button("scale", "GPA scale") +
    '</div><p class="subline">Unofficial estimates · Overall average ' +
    (averages.length
      ? (averages.reduce((a, b) => a + b, 0) / averages.length).toFixed(1) + "%"
      : "—") +
    " · GPA " +
    gpa +
    '</p><div class="gridcards">' +
    S.classes
      .map((c) => {
        let items = S.grades.filter((g) => g.classId === c.id),
          av = gradeAverage(items);
        return (
          '<section class="card">' +
          head(
            esc(c.title),
            "<b>" + (av === null ? "—" : av.toFixed(1) + "%") + "</b>",
          ) +
          (items
            .map((g) =>
              act(
                "edit:grades:" + g.id,
                '<b class="grow">' +
                  esc(g.title) +
                  "</b><small>" +
                  esc(g.points) +
                  " / " +
                  esc(g.possible) +
                  "</small>",
                "scheduleitem",
              ),
            )
            .join("") || empty("No grades recorded.")) +
          "</section>"
        );
      })
      .join("") +
    termGrades() +
    "</div>"
  );
}
function settings() {
  return (
    '<div class="sectionStack"><section class="card">' +
    head("Account and preferences") +
    '<a class="btn" href="/auth/pixile/link">Link Pixile Account</a>' + button("pixileLogout","Sign out of Pixile Study") + '' +
    '<div class="scheduleitem"><b class="grow">Student name</b>' +
    button("profile", S.name) +
    '</div><div class="scheduleitem"><b class="grow">Appearance</b>' +
    select("Theme", ["System", "Light", "Dark"], S.settings.theme) +
    '</div><label class="scheduleitem"><b class="grow">Enable grade tracking</b><input type="checkbox" data-control="Grades" ' +
    (S.settings.grades ? "checked" : "") +
    '></label></section><section class="card">' +
    head("Academic workspace") +
    '<div class="toolbar">' +
    button("customize", "Dashboard widgets") +
    button("feeds", "Calendar subscriptions") +
    button("new:classes", "Add class") +
    button("onboard", "Set up workspace") +
    '</div></section><section class="card">' +
    head("Your data") +
    '<p class="subline">' +
    (dirty ? "Changes waiting to synchronize." : "Workspace synchronized.") +
    '</p><div class="toolbar">' +
    button("export", "Export workspace") +
    button("deleteAccount", "Delete workspace and account data") +
    "</div></section></div>"
  );
}
function field(
  label,
  name,
  val = "",
  type = "text",
  opts = null,
  wide = false,
) {
  let control;
  if (opts)
    control =
      '<select name="' +
      name +
      '">' +
      opts
        .map((x) => {
          let [v, l] = Array.isArray(x) ? x : [x, x];
          return (
            '<option value="' +
            esc(v) +
            '" ' +
            (v === val ? "selected" : "") +
            ">" +
            esc(l) +
            "</option>"
          );
        })
        .join("") +
      "</select>";
  else if (type === "textarea")
    control = '<textarea name="' + name + '">' + esc(val) + "</textarea>";
  else
    control =
      '<input name="' +
      name +
      '" type="' +
      type +
      '" value="' +
      esc(val) +
      '" ' +
      (name === "title" ? 'required maxlength="300" autofocus' : "") +
      (type === "number" ? ' min="0" step="any"' : "") +
      ">";
  return (
    '<label class="field ' +
    (wide ? "wide" : "") +
    '">' +
    esc(label) +
    control +
    "</label>"
  );
}
const names = {
  tasks: "assignment",
  classes: "class",
  projects: "project",
  events: "event",
  grades: "grade",
};
function edit(k, id, defaults = {}) {
  let r = id
    ? S[k].find((x) => x.id === id)
    : {
        classId: screen.startsWith("class/")
          ? screen.slice(6)
          : S.classes[0]?.id,
        date: day(),
        status: "Not started",
        priority: "Medium",
        type: "Homework",
        ...defaults,
      };
  if (!r) return;
  let f = (label, n, type = "text", opts = null, wide = false) =>
      field(label, n, r[n], type, opts, wide),
    course = f("Class", "classId", "text", [
      ["", "No class"],
      ...S.classes.map((c) => [c.id, c.title]),
    ]);
  let main = f(
      k === "classes" ? "Class name" : "Title",
      "title",
      "text",
      null,
      true,
    ),
    more = "";
  if (k === "tasks" || k === "projects") {
    main +=
      course +
      f("Priority", "priority", "text", ["Low", "Medium", "High"]) +
      f("Due date", "date", "date") +
      (k === "tasks"
        ? f("Due time", "time", "time") +
          f("Status", "status", "text", statuses) +
          f("Type", "type", "text", [
            ...new Set(
              [
                "Homework",
                "Worksheet",
                "Reading",
                "Essay",
                "Lab",
                "Presentation",
                "Quiz",
                "Exam",
                "Custom",
                r.type,
              ].filter(Boolean),
            ),
          ]) +
          f("Estimated minutes", "estimate", "number") +
          f("Actual minutes", "actual", "number")
        : f("Start date", "start", "date"));
    more =
      f("Description", "description", "textarea", null, true) +
      f("Personal notes", "notes", "textarea", null, true) +
      f("Research or resource link", "link", "url", null, true) +
      (k === "tasks"
        ? f("Assigned date", "assigned", "date") +
          f("Recurrence", "recurrence", "text", [
            "None",
            "Daily",
            "Weekly",
            "Monthly",
          ]) +
          f("Custom type name", "customType")
        : f("Group members", "members", "text", null, true)) +
      f("Subtasks, one per line", "stepText", "textarea", null, true).replace(
        '<textarea name="stepText">',
        '<textarea name="stepText">' +
          esc((r.steps || []).map((x) => x.title).join("\n")),
      ) +
      '<label class="field wide">Attach a PDF, PNG, JPEG, or text file (up to 256 KB)<input name="attachment" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt"></label>' +
      (r.file
        ? act("file:" + k + ":" + r.id, "Download " + esc(r.file.name), "btn")
        : "");
  }
  if (k === "classes")
    main +=
      f("Teacher", "teacher") +
      f("Room", "room") +
      f("Color", "color", "text", [
        "green",
        "purple",
        "orange",
        "blue",
        "pink",
      ]) +
      f("Icon", "icon", "text", [
        "book",
        "leaf",
        "sigma",
        "landmark",
        "grades",
      ]) +
      f("School", "school") +
      f("Academic term", "term") +
      f("Class period", "period") +
      f("Starts at", "time", "time") +
      f("Meeting weekdays (Sun=0, Mon=1 … Sat=6)", "days", "text", null, true) +
      f("Teacher email", "contact", "email") +
      f("Classroom link", "link", "url") +
      f("Notes", "notes", "textarea", null, true);
  if (k === "events")
    main +=
      f("Date", "date", "date") +
      f("Time", "time", "time") +
      course +
      f("Category", "type", "text", ["Personal", "Academic break"]) +
      f("Description", "description", "textarea", null, true);
  if (k === "grades")
    main +=
      course +
      f("Category", "category") +
      f("Points earned", "points", "number") +
      f("Points possible", "possible", "number") +
      f("Category weight", "weight", "number");
  modal(
    (id ? "Edit " : "New ") + names[k],
    '<form id="record" data-kind="' +
      k +
      '" data-id="' +
      esc(id || "") +
      '"><div class="fields">' +
      main +
      "</div>" +
      (more
        ? '<details><summary>Details, subtasks & attachments</summary><div class="fields">' +
          more +
          "</div></details>"
        : "") +
      '<div class="footer">' +
      (id
        ? button("remove:" + k + ":" + id, "Delete") +
          (k === "tasks"
            ? button("archive:" + id, r.archived ? "Restore" : "Archive") +
              button("duplicate:" + id, "Duplicate")
            : "")
        : "") +
      '<button class="btn primary">Save ' +
      names[k] +
      "</button></div></form>",
  );
}
function stepsUI(k, r) {
  return (
    (r.steps || [])
      .map(
        (s, i) =>
          '<label class="inlinecheck" style="padding-left:' +
          Math.min(5, Number(s.depth) || 0) * 12 +
          'px"><input type="checkbox" data-step="' +
          k +
          ":" +
          esc(r.id) +
          ":" +
          i +
          '" ' +
          (s.done ? "checked" : "") +
          ">" +
          esc(s.title) +
          (s.date ? " · " + esc(fmt(s.date)) : "") +
          (s.depends ? " · after " + esc(s.depends) : "") +
          "</label>",
      )
      .join("") || empty("No subtasks yet.")
  );
}
let projectView = "Checklist";
function project(id) {
  let p = S.projects.find((x) => x.id === id);
  if (!p) return;
  let steps = p.steps || [];
  modal(
    p.title,
    '<div class="between">' +
      tag(cby(p.classId)) +
      "<b>" +
      pct(p) +
      '% complete</b></div><div class="meter"><i style="width:' +
      pct(p) +
      '%"></i></div><p class="subline">' +
      esc(p.description || "Due " + fmt(p.date)) +
      "</p>" +
      select("Project view", ["Checklist", "Board", "Timeline"], projectView) +
      (projectView === "Checklist"
        ? stepsUI("projects", p)
        : projectView === "Board"
          ? ["To do", "Complete"]
              .map(
                (label, i) =>
                  "<h3>" +
                  label +
                  "</h3>" +
                  steps
                    .filter((x) => !!x.done === !!i)
                    .map(
                      (x) =>
                        '<div class="scheduleitem">' + esc(x.title) + "</div>",
                    )
                    .join(""),
              )
              .join("")
          : steps
              .slice()
              .sort((a, b) =>
                (a.date || "9999").localeCompare(b.date || "9999"),
              )
              .map(
                (x) =>
                  '<div class="scheduleitem">' +
                  esc(x.date || "Unscheduled") +
                  " · " +
                  esc(x.title) +
                  "</div>",
              )
              .join("")) +
      '<div class="footer">' +
      button("milestone:" + id, "Add task or milestone", "plus") +
      button("edit:projects:" + id, "Edit project") +
      "</div>",
  );
  dlg.dataset.project = id;
}
function download(name, body, type) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function ask(title, body, action) {
  modal(
    title,
    "<p>" +
      esc(body) +
      '</p><div class="footer">' +
      button("close", "Cancel") +
      button(action, "Confirm", null, true) +
      "</div>",
  );
}
async function feeds() {
  modal("Calendar subscriptions", empty("Loading calendars…"));
  let [f, im] = await Promise.all([request("feeds"), request("imports")]);
  feedItems = f;
  imports = im;
  modal(
    "Calendar subscriptions",
    '<p class="subline">Subscription links reflect changes when your calendar provider refreshes. Keep these links private.</p><form id="createFeed"><div class="fields">' +
      field("Class filter", "classId", "", "text", [
        ["", "All classes"],
        ...S.classes.map((c) => [c.id, c.title]),
      ]) +
      field("Category filter", "kind", "", "text", [
        ["", "All events"],
        "Assignment",
        "Exam",
        "Project",
        "Milestone",
        "Class",
        "Personal",
        "Academic break",
      ]) +
      '</div><label class="inlinecheck"><input type="checkbox" name="description">Include descriptions</label><button class="btn primary">Create subscription</button></form>' +
      f
        .map(
          (r) =>
            '<div class="line"></div><b>' +
            esc(cby(r.options.classId)?.title || "All classes") +
            " · " +
            esc(r.options.kind || "All events") +
            '</b><div class="toolbar">' +
            button("copy:" + r.token, "Copy URL") +
            button("ics:" + r.token, "Download ICS") +
            button("rotate:" + r.token, "Regenerate") +
            button("revoke:" + r.token, "Revoke") +
            "</div>",
        )
        .join("") +
      '<details><summary>Subscription setup instructions</summary><p>Apple Calendar: File → New Calendar Subscription. Google Calendar: Other calendars → From URL. Outlook: Add calendar → Subscribe from web. Paste the copied URL and confirm.</p><p>A calendar provider needs direct HTTPS access to the token URL. A private hosting sign-in gate prevents external refreshes.</p></details><div class="line"></div><h3>Import read-only calendar</h3><form id="importFeed" class="sectionStack">' +
      field("Google, Outlook or iCloud ICS URL", "url", "", "url", null, true) +
      '<button class="btn">Import calendar</button></form>' +
      im
        .map(
          (r) =>
            '<div class="scheduleitem"><span class="grow">' +
            r.events.length +
            " read-only events · refreshed " +
            new Date(r.refreshed).toLocaleDateString() +
            "</span>" +
            button("unimport:" + r.id, "Remove") +
            "</div>",
        )
        .join(""),
  );
}
function customize() {
  let keys = {
    week: "Week at a glance",
    assign: "Assignments",
    focus: "Focus timer",
    schedule: "Today’s schedule",
    projects: "Active projects",
    progress: "Weekly progress",
    deadlines: "Academic countdowns",
    workload: "Daily workload",
  };
  let w = S.settings.widgets;
  modal(
    "Customize dashboard",
    [...w, ...Object.keys(keys).filter((k) => !w.includes(k))]
      .map(
        (k) =>
          '<div class="scheduleitem"><label class="inlinecheck grow"><input type="checkbox" data-widget="' +
          k +
          '" ' +
          (w.includes(k) ? "checked" : "") +
          ">" +
          keys[k] +
          "</label>" +
          (w.includes(k)
            ? act(
                "widgetup:" + k,
                "↑",
                "iconbtn",
                'aria-label="Move widget earlier"',
              ) +
              act(
                "widgetdown:" + k,
                "↓",
                "iconbtn",
                'aria-label="Move widget later"',
              )
            : "") +
          "</div>",
      )
      .join("") +
      '<div class="footer">' +
      button("close", "Done", null, true) +
      "</div>",
  );
}
function search() {
  modal(
    "Search workspace",
    '<input id="globalSearch" aria-label="Search workspace" autofocus placeholder="Search assignments, projects, classes…"><div id="results" class="dialoglist"></div>',
  );
  searchResults("");
}
function searchResults(q) {
  let rows = [
    ...S.tasks
      .filter((x) => !x.archived)
      .map((x) => [x, "edit:tasks:", "assignments"]),
    ...S.projects.map((x) => [x, "project:", "projects"]),
    ...S.classes.map((x) => [x, "go:class/", "book"]),
    ...S.events.map((x) => [x, "edit:events:", "calendar"]),
  ]
    .filter(([x]) => x.title.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 20);
  $("#results").innerHTML =
    rows
      .map(([x, a, i]) =>
        act(a + x.id, I(i) + "<span>" + esc(x.title) + "</span>"),
      )
      .join("") || empty("No matching results.");
}
function profile(first = false) {
  modal(
    first ? "Set up your workspace" : "Student profile",
    '<form id="profileForm"><div class="fields">' +
      field("Your name", "name", S.name, "text", null, true) +
      (first
        ? '<label class="inlinecheck wide"><input type="checkbox" name="clear">Start with an empty workspace</label>'
        : "") +
      '</div><div class="footer"><button class="btn primary">Save preferences</button></div></form>',
  );
}
const templates = {
  "Research paper": [
    "Choose a research question",
    "Gather sources",
    "Outline the argument",
    "Write a first draft",
    "Revise and cite sources",
  ],
  Presentation: [
    "Define the topic",
    "Outline slides",
    "Design slides",
    "Rehearse",
  ],
  "Science project": [
    "Form a hypothesis",
    "Plan the experiment",
    "Gather observations",
    "Analyze results",
    "Prepare the report",
  ],
  "Group assignment": [
    "Assign roles",
    "Agree on milestones",
    "Complete individual contributions",
    "Review together",
  ],
};
async function action(value) {
  const [a, b, ...rest] = value.split(":"),
    id = rest.join(":");
  switch (a) {
    case "pixileLogout": { if(dirty||syncing)return toast("Wait for workspace changes to sync before signing out.");const form=document.createElement("form");form.method="POST";form.action="/auth/logout";document.body.append(form);form.submit();return }
    case "retry":
      return init();
    case "close":
      return dlg.close();
    case "go":
      return go(b);
    case "rail":
      if (innerWidth <= 800) {
        mobile = !mobile;
        collapsed = false;
      } else collapsed = !collapsed;
      return render();
    case "quick":
      return modal(
        "Quick add",
        '<div class="dialoglist">' +
          Object.entries(names)
            .filter(([k]) => k !== "grades" || S.settings.grades)
            .map(([k, n]) =>
              act(
                "new:" + k,
                I(
                  {
                    tasks: "assignments",
                    classes: "book",
                    projects: "projects",
                    events: "calendar",
                    grades: "grades",
                  }[k],
                ) +
                  "<b>" +
                  n[0].toUpperCase() +
                  n.slice(1) +
                  "</b>",
              ),
            )
            .join("") +
          "</div>",
      );
    case "new":
      return edit(b);
    case "edit":
      return edit(b, id);
    case "project":
      return project(b);
    case "profile":
      return profile();
    case "onboard":
      return profile(true);
    case "customize":
      return customize();
    case "search":
      return search();
    case "notifications":
      return modal(
        "Upcoming reminders",
        taskRows(
          active()
            .filter((t) => t.date <= day(2))
            .sort((a, b) => a.date.localeCompare(b.date)),
        ),
      );
    case "tab":
      taskTab = b;
      selectedDay = "";
      return render();
    case "week":
      weekStart = day(+b, parseDay(weekStart));
      return render();
    case "pickday":
      selectedDay = b;
      return render();
    case "clearDay":
      selectedDay = "";
      return render();
    case "todayList":
    case "weekList":
    case "examsList":
    case "doneList":
      filter = {
        todayList: "Today",
        weekList: "This week",
        examsList: "Exams",
        doneList: "Completed",
      }[a];
      view = "List";
      return go("Assignments");
    case "check": {
      let t = taskby(b),
        before = structuredClone(t);
      let finished = !done(t);
      t.status = finished ? "Completed" : "Not started";
      t.completed = finished ? day() : "";
      t.modified = new Date().toISOString();
      let next;
      if (finished && ["Daily", "Weekly", "Monthly"].includes(t.recurrence)) {
        let d = parseDay(t.date);
        if (t.recurrence === "Monthly") d.setMonth(d.getMonth() + 1);
        else d.setDate(d.getDate() + (t.recurrence === "Weekly" ? 7 : 1));
        next = {
          ...structuredClone(t),
          date: day(0, d),
          id: uid(),
          completed: "",
          status: "Not started",
          actual: 0,
        };
        S.tasks.push(next);
      }
      if (dlg.open) dlg.close();
      save();
      toast(finished ? "Assignment completed." : "Assignment reopened.", () => {
        Object.assign(t, before);
        if (next) S.tasks = S.tasks.filter((x) => x.id !== next.id);
        save();
      });
      break;
    }
    case "undo":
      if (undoFn) undoFn();
      $("#toast").className = "";
      break;
    case "duplicate": {
      let t = {
        ...structuredClone(taskby(b)),
        id: uid(),
        title: taskby(b).title + " (copy)",
        modified: new Date().toISOString(),
      };
      S.tasks.push(t);
      save();
      return edit("tasks", t.id);
    }
    case "archive": {
      let t = taskby(b);
      t.archived = !t.archived;
      dlg.close();
      save();
      toast(
        t.archived ? "Assignment archived." : "Assignment restored.",
        () => {
          t.archived = !t.archived;
          save();
        },
      );
      break;
    }
    case "remove":
      return ask(
        "Delete " + names[b] + "?",
        "This item will be removed from your workspace.",
        "confirmedRemove:" + b + ":" + id,
      );
    case "confirmedRemove": {
      let obj = S[b].find((x) => x.id === id);
      S[b] = S[b].filter((x) => x.id !== id);
      dlg.close();
      save();
      toast("Item removed.", () => {
        S[b].push(obj);
        save();
      });
      break;
    }
    case "sel":
      selected.has(b) ? selected.delete(b) : selected.add(b);
      return render();
    case "bulk":
      bulk = !bulk;
      selected.clear();
      return render();
    case "bulkEdit":
      if (!selected.size) return toast("Select assignments first.");
      return modal(
        "Edit selected assignments",
        '<form id="bulkForm">' +
          field("Set status", "status", "", "text", statuses) +
          '<div class="footer"><button class="btn primary">Apply changes</button></div></form>',
      );
    case "templates":
      return modal(
        "Project templates",
        '<div class="dialoglist">' +
          Object.keys(templates)
            .map((t) => act("template:" + t, I("projects") + esc(t)))
            .join("") +
          "</div>",
      );
    case "template":
      return edit("projects", null, {
        title: b,
        steps: templates[b].map((title) => ({ title, done: false })),
      });
    case "milestone":
      return modal(
        "Add task or milestone",
        '<form id="milestone" data-id="' +
          esc(b) +
          '"><div class="fields">' +
          field("Title", "title", "", "text", null, true) +
          field("Scheduled date", "date", "", "date") +
          field("Estimated minutes", "estimate", 25, "number") +
          field("Depends on", "depends", "", "text", [
            ["", "No dependency"],
            ...S.projects.find((x) => x.id === b).steps.map((x) => x.title),
          ]) +
          field("Nesting level", "depth", 0, "number") +
          '</div><div class="footer"><button class="btn primary">Add task</button></div></form>',
      );
    case "event":
      if (b === "Class") return go("class/" + id);
      if (b === "Project") return project(id);
      if (b === "Milestone")
        return project(eventsFor(S).find((x) => x.id === id)?.parent);
      if (b === "Imported") {
        let e = imports
          .flatMap((r) =>
            r.events.map((e) => ({ ...e, id: r.id + "/" + e.id })),
          )
          .find((x) => x.id === id);
        return modal(
          e?.title || "Imported event",
          "<p>Read-only calendar event · " +
            esc(fmt(e?.date)) +
            " " +
            esc(timeString(e?.time)) +
            "</p>",
        );
      }
      return edit(["Exam", "Assignment"].includes(b) ? "tasks" : "events", id);
    case "calnow":
      calDate = day();
      return render();
    case "calmove": {
      let d = parseDay(calDate);
      if (calView === "Month") {
        d.setDate(1);
        d.setMonth(d.getMonth() + Number(b));
      } else
        d.setDate(
          d.getDate() +
            Number(b) * (calView === "Day" ? 1 : calView === "Week" ? 7 : 30),
        );
      calDate = day(0, d);
      return render();
    }
    case "plan":
      S.plan = planFor(S);
      save();
      return toast("Study plan updated.");
    case "plancheck":
    case "planup":
      if (!S.plan.length) S.plan = planFor(S);
      if (a === "plancheck") S.plan[b].complete = !S.plan[b].complete;
      else if (+b > 0)
        [S.plan[b], S.plan[Number(b) - 1]] = [S.plan[Number(b) - 1], S.plan[b]];
      return save();
    case "startFocus":
    case "break": {
      if (timer) {
        if (a === "break") toast("Finish or cancel the active session first.");
        return go("Focus mode");
      }
      let total = (a === "break" ? S.settings.rest : S.settings.study) * 60;
      timer = {
        mode: a === "break" ? "Break" : "Study",
        taskId: S.settings.focusTask || "",
        total,
        left: total,
        end: Date.now() + total * 1000,
      };
      cache();
      return go("Focus mode");
    }
    case "pause":
      if (!timer) return;
      if (timer.end) {
        timer.left = Math.max(0, Math.ceil((timer.end - Date.now()) / 1000));
        timer.end = 0;
      } else timer.end = Date.now() + timer.left * 1000;
      cache();
      return render();
    case "finishFocus":
      return endTimer(false);
    case "cancelFocus":
      return ask(
        "Cancel session?",
        "Elapsed time will be discarded.",
        "discardFocus",
      );
    case "discardFocus":
      timer = null;
      cache();
      dlg.close();
      return render();
    case "feeds":
      return feeds();
    case "copy":
      await navigator.clipboard.writeText(
        location.origin + "/api/calendar/feed/" + b + ".ics",
      );
      return toast("Subscription URL copied.");
    case "ics": {
      const r = await fetch("/api/calendar/feed/" + b + ".ics");
      if (!r.ok) throw Error("Download failed.");
      return download("pixile-study.ics", await r.text(), "text/calendar");
    }
    case "rotate":
    case "revoke":
      return ask(
        a === "rotate"
          ? "Regenerate subscription URL?"
          : "Revoke subscription?",
        "The old subscription URL will stop working.",
        "feedAction:" + a + ":" + b,
      );
    case "feedAction":
      await request("feeds", b === "rotate" ? "PATCH" : "DELETE", {
        token: id,
      });
      return feeds();
    case "unimport":
      await request("imports", "DELETE", { id: b });
      await feeds();
      return render();
    case "export":
      return download(
        "pixile-study.json",
        JSON.stringify(S, null, 2),
        "application/json",
      );
    case "deleteAccount":
      return ask(
        "Delete workspace data?",
        "All records, uploaded files and subscription tokens will be permanently deleted. Export a copy first.",
        "deleteConfirmed",
      );
    case "deleteConfirmed":
      await request("state", "DELETE");
      localStorage.removeItem("pixile.workspace");
      localStorage.removeItem("pixile.timer." + owner);
      location.reload();
      break;
    case "remote":
    case "local": {
      const r = await request("state");
      if (a === "remote") S = r.data;
      revision = r.revision;
      dirty = a === "local";
      conflicted = false;
      dlg.close();
      cache();
      render();
      return sync();
    }
    case "widgetup":
    case "widgetdown": {
      let w = S.settings.widgets,
        i = w.indexOf(b),
        j = i + (a === "widgetup" ? -1 : 1);
      if (j >= 0 && j < w.length) [w[i], w[j]] = [w[j], w[i]];
      save();
      return customize();
    }
    case "file": {
      let f = S[b].find((x) => x.id === id)?.file;
      if (!f) return;
      return download(
        f.name,
        Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)),
        "application/octet-stream",
      );
    }
    case "calculator":
      return modal(
        "Grade calculators",
        '<form id="calc"><div class="fields">' +
          field(
            "Calculation",
            "mode",
            "",
            "text",
            ["Final exam target", "What-if grade"],
            true,
          ) +
          field("Current average (%)", "average", 85, "number") +
          field("Final weight (%)", "weight", 20, "number") +
          field(
            "Target or hypothetical score (%)",
            "target",
            90,
            "number",
            null,
            true,
          ) +
          '</div><div class="footer"><button class="btn primary">Calculate</button></div><p id="calcResult"></p></form>',
      );
    case "scale":
      return modal(
        "GPA scale",
        '<form id="gpa"><p class="subline">Minimum percentage for each grade point level.</p><div class="fields">' +
          (S.settings.scale || [90, 80, 70, 60])
            .map((n, i) => field(4 - i + " grade points", "v" + i, n, "number"))
            .join("") +
          '</div><div class="footer"><button class="btn primary">Save scale</button></div></form>',
      );
  }
}
document.addEventListener("click", (e) => {
  let b = e.target.closest("[data-a]");
  if (b) {
    e.preventDefault();
    Promise.resolve(action(b.dataset.a)).catch((err) => toast(err.message));
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "globalSearch") searchResults(e.target.value);
});
document.addEventListener("change", (e) => {
  let el = e.target,
    v = el.value,
    k = el.dataset.control;
  if (el.dataset.step) {
    let [kind, id, i] = el.dataset.step.split(":"),
      r = S[kind].find((x) => x.id === id),
      step = r.steps[i];
    if (
      el.checked &&
      step.depends &&
      !r.steps.find((x) => x.title === step.depends)?.done
    ) {
      el.checked = false;
      return toast("Complete the dependency first.");
    }
    step.done = el.checked;
    r.modified = new Date().toISOString();
    save();
    if (kind === "projects") project(id);
    return;
  }
  if (el.dataset.widget) {
    let key = el.dataset.widget;
    S.settings.widgets = el.checked
      ? [...S.settings.widgets, key]
      : S.settings.widgets.filter((x) => x !== key);
    save();
    return customize();
  }
  if (el.dataset.plan !== undefined) {
    if (!S.plan.length) S.plan = planFor(S);
    S.plan[+el.dataset.plan].minutes = Math.max(
      1,
      Math.min(1440, Number(v) || 1),
    );
    return save();
  }
  if (k === "View") view = v;
  else if (k === "Filter") filter = v;
  else if (k === "Sort") order = v;
  else if (k === "Calendar view") calView = v;
  else if (k === "Calendar class") calClass = v;
  else if (k === "Event type") calKind = v;
  else if (k === "Project view") {
    projectView = v;
    return project(dlg.dataset.project);
  } else if (k === "Theme") {
    S.settings.theme = v;
    return save();
  } else if (k === "Grades") {
    S.settings.grades = el.checked;
    return save();
  } else if (k === "Available") {
    S.settings.available = Math.max(5, Math.min(1440, +v || 90));
    return save();
  } else if (k === "Focus assignment") {
    S.settings.focusTask = v;
    if (timer) timer.taskId = v;
    return save();
  } else if (k === "Session notes") {
    S.settings.sessionNotes = v;
    return save();
  } else if (screen === "Focus mode" && ["study", "rest"].includes(el.name)) {
    S.settings[el.name] = Math.max(1, Math.min(240, Math.round(+v) || 5));
    return save();
  } else return;
  render();
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  let form = e.target,
    b = Object.fromEntries(new FormData(form));
  try {
    if (form.id === "record") {
      let k = form.dataset.kind,
        id = form.dataset.id,
        r = id ? S[k].find((x) => x.id === id) : { id: uid() },
        file = b.attachment;
      delete b.attachment;
      b.title = b.title.trim();
      if (!b.title) throw Error("Enter a title.");
      if (["projects", "tasks", "events"].includes(k) && !b.date)
        throw Error("Choose a date.");
      if (k === "grades" && !(Number(b.possible) > 0))
        throw Error("Points possible must be greater than zero.");
      if (k === "classes" && b.days && !/^[0-6](,[0-6])*$/.test(b.days))
        throw Error("Use comma-separated weekdays, for example 1,3,5.");
      if (file?.size) {
        if (file.size > 262144) throw Error("Maximum file size is 256 KB.");
        const bytes = new Uint8Array(await file.arrayBuffer()),
          name = file.name.toLowerCase(),
          sig = [...bytes.slice(0, 8)].join(",");
        if (!(
          (name.endsWith(".pdf") &&
            new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-") ||
          (name.endsWith(".png") && sig === "137,80,78,71,13,10,26,10") ||
          (/\.jpe?g$/.test(name) && sig.startsWith("255,216,255")) ||
          (name.endsWith(".txt") && !bytes.includes(0))
        ))
          throw Error("Unsupported file content.");
        b.file = {
          name: file.name,
          data: btoa(Array.from(bytes, (c) => String.fromCharCode(c)).join("")),
        };
      }
      if ("stepText" in b) {
        b.steps = b.stepText
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean)
          .map(
            (x) =>
              r.steps?.find((s) => s.title === x) || {
                id: uid(),
                title: x,
                done: false,
              },
          );
        delete b.stepText;
      }
      if (b.type === "Custom" && b.customType) b.type = b.customType;
      if (k === "tasks" && done(b) && !done(r)) b.completed = day();
      if (k === "tasks" && !done(b)) b.completed = "";
      Object.assign(r, b, {
        modified: new Date().toISOString(),
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (!id) S[k].push(r);
      dlg.close();
      save();
      toast("Saved " + names[k] + ".");
    } else if (form.id === "profileForm") {
      if (!b.name.trim()) throw Error("Enter your name.");
      S.name = b.name.trim().slice(0, 80);
      if (b.clear) {
        if (!confirm("Clear all current academic records and start fresh?"))
          return;
        for (const k of [
          "tasks",
          "classes",
          "projects",
          "events",
          "sessions",
          "grades",
          "plan",
        ])
          S[k] = [];
      }
      S.welcome = false;
      dlg.close();
      save();
    } else if (form.id === "bulkForm") {
      for (let t of S.tasks.filter((t) => selected.has(t.id))) {
        t.status = b.status;
        t.modified = new Date().toISOString();
        t.completed = done(t) ? day() : "";
      }
      selected.clear();
      bulk = false;
      dlg.close();
      save();
    } else if (form.id === "milestone") {
      let p = S.projects.find((x) => x.id === form.dataset.id);
      p.steps.push({ ...b, id: uid(), done: false });
      p.modified = new Date().toISOString();
      save();
      project(p.id);
    } else if (form.id === "createFeed") {
      await request("feeds", "POST", b);
      await feeds();
    } else if (form.id === "importFeed") {
      await request("imports", "POST", b);
      await feeds();
      render();
    } else if (form.id === "gpa") {
      let scale = Object.values(b).map(Number);
      if (scale.some((x, i) => x > 100 || (i > 0 && x >= scale[i - 1])))
        throw Error("Enter descending thresholds between 0 and 100.");
      S.settings.scale = scale;
      dlg.close();
      save();
    } else if (form.id === "calc") {
      let w = +b.weight / 100;
      if (w <= 0 || w > 1)
        throw Error("Enter a weight above zero and at most 100%.");
      $("#calcResult").textContent =
        "Unofficial estimate · " +
        (b.mode === "Final exam target"
          ? "Required final score: " +
            ((+b.target - (1 - w) * +b.average) / w).toFixed(1)
          : "Projected average: " +
            ((1 - w) * +b.average + w * +b.target).toFixed(1)) +
        "%";
    }
  } catch (err) {
    toast(err.message);
  }
});
document.addEventListener("dragstart", (e) => {
  let b = e.target.closest("[draggable=true]");
  if (b) e.dataTransfer.setData("text/plain", b.dataset.a);
});
document.addEventListener("dragover", (e) => {
  if (e.target.closest("[data-date]")) e.preventDefault();
});
document.addEventListener("drop", (e) => {
  let cell = e.target.closest("[data-date]");
  if (!cell) return;
  e.preventDefault();
  let [_, kind, id] = e.dataTransfer.getData("text/plain").split(":");
  if (_ !== "event") return;
  let r = (
    ["Assignment", "Exam"].includes(kind)
      ? S.tasks
      : kind === "Project"
        ? S.projects
        : S.events
  ).find((x) => x.id === id);
  if (kind === "Milestone") {
    let event = eventsFor(S).find((x) => x.id === id),
      parent = S.projects.find((p) => p.id === event?.parent),
      step = parent?.steps.find((x) => x.title === event.title);
    if (step) {
      step.date = cell.dataset.date;
      step.modified = new Date().toISOString();
      save();
      toast("Milestone rescheduled.");
    }
    return;
  }
  if (r) {
    r.date = cell.dataset.date;
    r.modified = new Date().toISOString();
    save();
    toast("Event rescheduled.");
  }
});
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    search();
  } else if (
    !dlg.open &&
    !["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) &&
    e.key.toLowerCase() === "n"
  ) {
    e.preventDefault();
    action("quick");
  }
});
window.addEventListener("online", sync);
init();
