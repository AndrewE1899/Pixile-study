export const statuses = [
  "Not started",
  "In progress",
  "Ready to submit",
  "Submitted",
  "Completed",
  "Missing",
  "Excused",
];
export const done = (t) =>
  ["Completed", "Submitted", "Excused"].includes(t.status);
export const day = (offset = 0, base = new Date()) => {
  let d = new Date(base);
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};
export const parseDay = (s) => new Date(s + "T12:00:00");
export const uid = () => crypto.randomUUID();
export function seed() {
  const classes = [
    ["Biology", "green", "leaf", "Ms. Carter", "09:00", "B104"],
    ["Mathematics", "purple", "sigma", "Mr. Chen", "10:30", "A202"],
    ["English", "orange", "book", "Ms. Ellis", "13:00", "C108"],
    ["History", "blue", "landmark", "Dr. James", "14:30", "B201"],
  ].map(([title, color, icon, teacher, time, room], i) => ({
    id: "c" + i,
    title,
    color,
    icon,
    teacher,
    time,
    room,
    days: "1,2,3,4,5",
    term: "Fall",
    school: "My school",
  }));
  const tasks = [
    ["Cell structure worksheet", 0, 0, 30, "High", "Worksheet"],
    ["Quadratic equations practice", 1, 0, 45, "Medium", "Homework"],
    ["Literary analysis outline", 2, 1, 40, "Medium", "Essay"],
    ["Industrial Revolution reading", 3, 2, 25, "Low", "Reading"],
    ["Genetics unit quiz", 0, 4, 45, "High", "Quiz"],
    ["Functions and graphs exam", 1, 6, 75, "High", "Exam"],
    ["Annotate chapter three", 2, -1, 20, "Low", "Reading"],
  ].map(([title, c, date, estimate, priority, type], i) => ({
    id: "a" + i,
    title,
    classId: "c" + c,
    date: day(date),
    estimate,
    priority,
    type,
    status: i === 6 ? "Completed" : i === 1 ? "In progress" : "Not started",
    completed: i === 6 ? day(-1) : "",
    modified: new Date().toISOString(),
    steps: [],
  }));
  return {
    name: "Alex",
    classes,
    tasks,
    projects: [
      {
        id: "p1",
        title: "Ecosystem field journal",
        classId: "c0",
        date: day(12),
        priority: "Medium",
        steps: [
          { title: "Choose a habitat", done: true },
          { title: "Collect observations", done: false },
          { title: "Write the field report", done: false },
        ],
      },
    ],
    events: [],
    sessions: [],
    grades: [],
    settings: {
      theme: "System",
      grades: true,
      available: 90,
      study: 25,
      rest: 5,
      widgets: ["week", "assign", "focus", "schedule", "projects"],
    },
    plan: [],
    welcome: true,
  };
}
export function planFor(s) {
  let remaining = s.settings.available;
  return [
    ...s.tasks.filter((t) => !done(t) && !t.archived),
    ...s.projects.flatMap((p) =>
      (p.steps || [])
        .filter(
          (x) =>
            !x.done &&
            (!x.depends || p.steps.find((d) => d.title === x.depends)?.done),
        )
        .map((x) => ({
          ...p,
          title: x.title,
          id: p.id + "/" + x.title,
          estimate: x.estimate || 25,
          date: x.date || p.date,
        })),
    ),
  ]
    .sort((a, b) => score(b) - score(a))
    .map((t) => {
      let minutes = Math.min(remaining, +t.estimate || 25);
      remaining -= minutes;
      return { ...t, minutes };
    })
    .filter((t) => t.minutes > 0);
}
function score(t) {
  let days = (parseDay(t.date) - parseDay(day())) / 86400000;
  return (
    100 -
    Math.max(-20, days) * 5 +
    ({ High: 12, Medium: 5, Low: 0 }[t.priority] || 0) +
    (["Exam", "Quiz"].includes(t.type) ? 8 : 0)
  );
}
export function eventsFor(s) {
  return [
    ...s.tasks
      .filter((x) => !x.archived)
      .map((x) => ({
        ...x,
        kind: ["Exam", "Quiz"].includes(x.type) ? "Exam" : "Assignment",
      })),
    ...s.projects.flatMap((p) => [
      { ...p, kind: "Project" },
      ...(p.steps || [])
        .filter((x) => x.date)
        .map((x, i) => ({
          ...x,
          id: p.id + "-m" + (x.id || i),
          parent: p.id,
          classId: p.classId,
          kind: "Milestone",
        })),
    ]),
    ...s.events.map((x) => ({ ...x, kind: x.type || "Event" })),
  ];
}
