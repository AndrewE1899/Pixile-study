const paths = {
  dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  assignments: "M8 4H5v17h14V4h-3 M9 3h6v4H9z M8 13l2 2 5-5",
  projects: "M3 7V5h7l2 3h9v12H3z",
  calendar: "M3 6h18v15H3z M7 3v6 M17 3v6 M3 11h18",
  planner: "M4 5h10 M4 11h7 M4 17h5 M16 12l5 5-4 4-5-5z",
  focus:
    "M7 3h10 M12 3v3 M19 7l2-2 M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M12 10v5l3 1",
  analytics: "M4 3v18h17 M8 17v-5 M13 17V7 M18 17v-8",
  grades: "M2 8l10-5 10 5-10 5z M6 11v6q6 5 12 0v-6",
  settings: "M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0 M15 15l5 5",
  panel: "M3 4h18v16H3z M9 4v16",
  chevron: "m9 5 7 7-7 7",
  down: "m6 9 6 6 6-6",
  plus: "M12 5v14 M5 12h14",
  bell: "M5 17h14l-2-3V9a5 5 0 0 0-10 0v5z M10 20q2 2 4 0",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 6v6l4 2",
  check: "m4 12 5 5L20 6",
  checkcircle: "M21 12a9 9 0 1 1-4-7 M8 11l4 4 9-10",
  book: "M3 4q6-1 9 3 3-4 9-3v14q-6-1-9 2-3-3-9-2z M12 7v13",
  leaf: "M4 19q-3-11 15-15 3 17-11 15 M4 21l12-13",
  sigma: "M18 4H5l8 8-8 8h13",
  landmark: "M2 8l10-5 10 5z M5 11v7 M10 11v7 M15 11v7 M20 11v7 M3 21h18",
  play: "M8 4l12 8-12 8z",
  sun: "M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2",
  more: "M4 12h1 M11 12h1 M18 12h1",
  flag: "M5 21V4q4-3 7 0t8 0v10q-4 3-8 0t-7 0",
  list: "M8 6h13 M8 12h13 M8 18h13 M3 6h1 M3 12h1 M3 18h1",
  x: "M5 5l14 14 M19 5 5 19",
  menu: "M3 6h18 M3 12h18 M3 18h18",
  cup: "M5 5h12v9a6 6 0 0 1-12 0z M17 7h3v4l-3 2 M11 20v2 M6 22h10",
  link: "M10 8l3-3a5 5 0 0 1 7 7l-3 3 M14 16l-3 3a5 5 0 0 1-7-7l3-3 M8 16l8-8",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M3 21q0-11 9-11t9 11",
  board: "M3 4h18v16H3z M9 4v16 M15 4v16",
};
export function icon(name, size = 18) {
  return (
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    (paths[name] || paths.book) +
    '"/></svg>'
  );
}
