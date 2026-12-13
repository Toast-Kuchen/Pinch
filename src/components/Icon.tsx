const P: Record<string, string> = {
  book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z M8 7h7 M8 11h7",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16.5 16.5 21 21",
  cart: "M3 4h2l2.4 11h10.2l2-8H6.2 M9 19.5a1 1 0 1 0 0 .01 M17 19.5a1 1 0 1 0 0 .01",
  sliders: "M4 7h10 M18 7h2 M4 12h4 M12 12h8 M4 17h12 M20 17h0 M16 5v4 M10 10v4 M18 15v4",
  plus: "M12 5v14 M5 12h14",
  minus: "M5 12h14",
  download: "M12 3v12 M7 10l5 5 5-5 M5 21h14",
  heart: "M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.4-7 10-7 10z",
  trash: "M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13 M10 11v6 M14 11v6",
  edit: "M4 20l1-4L16 5l3 3L8 19z M14 7l3 3",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  up: "M5 15l7-7 7 7",
  down: "M5 9l7 7 7-7",
  check: "M5 12l5 5 9-10",
  x: "M6 6l12 12 M18 6L6 18",
  camera: "M4 8h3l2-3h6l2 3h3v11H4z M12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  file: "M7 3h7l4 4v14H7z M14 3v4h4 M10 12h5 M10 16h5",
  copy: "M9 9h11v11H9z M5 15V4h11",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  text: "M5 6h14 M5 12h14 M5 18h9",
  warn: "M12 4l9 16H3z M12 10v4 M12 17v.5",
  cloud: "M7 18a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1A3.5 3.5 0 0 1 17 18z",
  cloudoff: "M7 18a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 3-3.2 M17.2 11A3.5 3.5 0 0 1 17 18H9 M4 4l16 16",
  more: "M6 12h.01 M12 12h.01 M18 12h.01",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3a14 14 0 0 1 0 18 M12 3a14 14 0 0 0 0 18",
  share: "M12 3v12 M8 7l4-4 4 4 M5 12v8h14v-8",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l3 2",
  image: "M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M9 9.5a1 1 0 1 0 0 .01",
  refresh: "M20 11a8 8 0 0 0-14-4 M4 5v4h4 M4 13a8 8 0 0 0 14 4 M20 19v-4h-4",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 11v5 M12 8v.5",
  tag: "M3 12V4h8l9 9-8 8z M7.5 8.5h.01",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 20a6.5 6.5 0 0 1 13 0 M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 14a6 6 0 0 1 3.5 6",
  grip: "M9 6h.01 M15 6h.01 M9 12h.01 M15 12h.01 M9 18h.01 M15 18h.01",
  rotl: "M4 8v5h5 M4.6 13A8 8 0 1 0 8 6",
  rotr: "M20 8v5h-5 M19.4 13A8 8 0 1 1 16 6",
  wand: "M5 19L15 9 M13 7l4 4 M17 3v3 M15.5 4.5h3 M6 5v2 M5 6h2",
  calendar: "M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4 M8 14h.01 M12 14h.01 M16 14h.01 M8 17h.01 M12 17h.01",
  full: "M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5",
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 22, fill = false, className }: { name: IconName; size?: number; fill?: boolean; className?: string }) {
  const d = P[name] ?? "";
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} />
    </svg>
  );
}
