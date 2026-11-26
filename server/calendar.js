import ICAL from "ical.js";
import { eventsFor } from "../public/model.js";
const escape = (v) =>
  String(v || "")
    .replaceAll("\\", "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");
const stamp = (d) =>
  new Date(d)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
function fold(line) {
  let out = "",
    bytes = 0;
  for (const ch of line) {
    let n = new TextEncoder().encode(ch).length;
    if (bytes + n > 75) {
      out += "\r\n ";
      bytes = 1;
    }
    out += ch;
    bytes += n;
  }
  return out;
}
export function calendar(s, opts = {}) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pixile Study//Academic calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Pixile Study",
  ];
  const meetings = s.classes
    .filter((c) => c.days && c.time)
    .map((c) => ({
      ...c,
      classId: c.id,
      kind: "Class",
      date: c.start || c.modified?.slice(0, 10) || "2026-01-05",
      id: "meeting-" + c.id,
      weekdays: c.days
        .split(",")
        .map((n) => ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][+n])
        .filter(Boolean),
    }));
  for (const e of [...eventsFor(s), ...meetings]) {
    if (
      !e.date ||
      (opts.classId && opts.classId !== e.classId) ||
      (opts.kind && opts.kind !== e.kind)
    )
      continue;
    const d = e.date.replaceAll("-", "");
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + escape(e.id) + "@pixile.study",
      "DTSTAMP:" + stamp(e.modified || e.date),
      "LAST-MODIFIED:" + stamp(e.modified || e.date),
    );
    if (e.time) {
      const z = e.zone || "UTC";
      let target = Date.parse(e.date + "T" + e.time + ":00Z"),
        at = target;
      for (let i = 0; i < 3; i++) {
        const parts = Object.fromEntries(
          new Intl.DateTimeFormat("en-CA", {
            timeZone: z,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          })
            .formatToParts(at)
            .map((x) => [x.type, x.value]),
        );
        at +=
          target -
          Date.parse(
            parts.year +
              "-" +
              parts.month +
              "-" +
              parts.day +
              "T" +
              parts.hour +
              ":" +
              parts.minute +
              ":00Z",
          );
      }
      lines.push("DTSTART:" + stamp(at));
    } else lines.push("DTSTART;VALUE=DATE:" + d);
    if (e.weekdays?.length)
      lines.push("RRULE:FREQ=WEEKLY;BYDAY=" + e.weekdays.join(","));
    lines.push("SUMMARY:" + escape(e.title));
    if (opts.description) lines.push("DESCRIPTION:" + escape(e.description));
    lines.push("END:VEVENT");
  }
  return lines.concat("END:VCALENDAR").map(fold).join("\r\n") + "\r\n";
}
export function importEvents(raw, now = new Date()) {
  const doc = new ICAL.Component(ICAL.parse(raw)),
    events = new Map(),
    components = doc.getAllSubcomponents("vevent");
  const exceptions = new Map();
  for (const component of components) {
    const ev = new ICAL.Event(component);
    if (ev.isRecurrenceException()) {
      const group = exceptions.get(ev.uid) || [];
      group.push(ev);
      exceptions.set(ev.uid, group);
    }
  }
  const until = now.getTime() + 366 * 86400000,
    since = now.getTime() - 31 * 86400000;
  for (const component of components) {
    const event = new ICAL.Event(component, {
      exceptions: exceptions.get(component.getFirstPropertyValue("uid")) || [],
    });
    if (event.isRecurrenceException() || !event.uid || !event.startDate)
      continue;
    const emit = (start, item, occurrence = "") => {
      if (item.component.getFirstPropertyValue("status") === "CANCELLED")
        return;
      const id = item.uid + (occurrence ? "#" + occurrence : "");
      let iso = start.toString(),
        stamp = "";
      if (!start.isDate && start.zone.tzid !== "floating")
        stamp = start.toJSDate().toISOString();
      events.set(id, {
        id,
        title: item.summary || "Untitled event",
        date: iso.slice(0, 10),
        time: start.isDate ? "" : iso.slice(11, 16),
        instant: stamp,
        kind: "Imported",
        readOnly: true,
      });
    };
    if (!event.isRecurring()) {
      emit(event.startDate, event);
      continue;
    }
    const iter = event.iterator();
    let next,
      iterations = 0;
    while ((next = iter.next()) && iterations++ < 20000) {
      let ms = next.toJSDate().getTime();
      if (ms > until) break;
      if (ms < since) continue;
      const detail = event.getOccurrenceDetails(next);
      emit(detail.startDate, detail.item, next.toString());
      if (events.size > 10000)
        throw Error("Calendar has too many occurrences.");
    }
  }
  return [...events.values()];
}
export async function readExternal(raw) {
  let u = new URL(raw);
  const hosts = [
    "calendar.google.com",
    "outlook.live.com",
    "outlook.office365.com",
    "outlook.office.com",
  ];
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    !(
      hosts.includes(u.hostname) ||
      /^p\d+-caldav\.icloud\.com$/.test(u.hostname)
    )
  )
    throw Error(
      "Use an HTTPS calendar.google.com, Outlook, or iCloud feed URL.",
    );
  const r = await fetch(u, {
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw Error("Calendar provider returned an error.");
  const reader = r.body.getReader();
  let text = "",
    n = 0;
  const decoder = new TextDecoder();
  while (true) {
    const p = await reader.read();
    if (p.done) break;
    n += p.value.length;
    if (n > 1000000) {
      await reader.cancel();
      throw Error("Calendar exceeds 1 MB.");
    }
    text += decoder.decode(p.value, { stream: true });
  }
  if (!text.includes("BEGIN:VCALENDAR"))
    throw Error("The URL did not return a calendar.");
  return importEvents(text);
}
