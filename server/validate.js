function attachment(f) {
  if (!f) return;
  if (
    typeof f.name !== "string" ||
    typeof f.data !== "string" ||
    f.data.length > 349528
  )
    throw Error("File exceeds 256 KB.");
  let bytes = atob(f.data),
    name = f.name.toLowerCase();
  if (
    bytes.length > 262144 ||
    !(
      (name.endsWith(".pdf") && bytes.startsWith("%PDF-")) ||
      (name.endsWith(".png") && bytes.startsWith("\x89PNG\r\n\x1a\n")) ||
      (/\.jpe?g$/.test(name) && bytes.startsWith("\xff\xd8\xff")) ||
      (name.endsWith(".txt") && !bytes.includes("\0"))
    )
  )
    throw Error("Unsupported attachment.");
}
export function validate(s) {
  const text = (v, max) => typeof v === "string" && v.length <= max;
  const number = (v, min, max) =>
    v !== undefined &&
    Number.isFinite(Number(v)) &&
    Number(v) >= min &&
    Number(v) <= max;
  if (
    !text(s?.name, 80) ||
    !s.settings ||
    ![
      "classes",
      "tasks",
      "projects",
      "events",
      "sessions",
      "grades",
      "plan",
    ].every((k) => Array.isArray(s[k]))
  )
    throw Error("Invalid workspace.");
  for (const k of ["study", "rest", "available"])
    if (!number(s.settings[k], 1, 1440)) throw Error("Invalid study duration.");
  if (
    !Array.isArray(s.settings.widgets) ||
    s.settings.widgets.some(
      (x) =>
        ![
          "week",
          "assign",
          "focus",
          "schedule",
          "projects",
          "progress",
          "deadlines",
          "workload",
        ].includes(x),
    )
  )
    throw Error("Invalid dashboard widgets.");
  for (const k of [
    "tasks",
    "classes",
    "projects",
    "events",
    "grades",
    "sessions",
  ]) {
    const ids = new Set();
    for (const r of s[k]) {
      if (!text(r.id, 120) || !/^[a-zA-Z\d_-]+$/.test(r.id) || ids.has(r.id))
        throw Error("Invalid or duplicate record ID.");
      ids.add(r.id);
      if (k !== "sessions" && (!text(r.title, 300) || !r.title.trim()))
        throw Error("Enter a valid title.");
      if (
        r.date &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) ||
          !Number.isFinite(Date.parse(r.date)))
      )
        throw Error("Invalid date.");
      if (r.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time))
        throw Error("Invalid time.");
      if (r.modified && !Number.isFinite(Date.parse(r.modified)))
        throw Error("Invalid modification time.");
      for (const key of [
        "estimate",
        "actual",
        "minutes",
        "points",
        "possible",
        "weight",
      ])
        if (r[key] != null && !number(r[key], 0, 10000000))
          throw Error("Invalid number.");
      if (
        r.steps &&
        (!Array.isArray(r.steps) ||
          r.steps.some(
            (x) => !text(x.title, 300) || (x.depth && !number(x.depth, 0, 20)),
          ))
      )
        throw Error("Invalid project steps.");
      attachment(r.file);
    }
  }
  if (s.plan.some((x) => !text(x.title, 300) || !number(x.minutes, 1, 1440)))
    throw Error("Invalid study plan.");
}
