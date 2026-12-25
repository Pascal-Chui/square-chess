import type { ReactNode } from "react";
export type IconName = "home"|"game"|"settings"|"download"|"arrow-right"|"arrow-left"|"first"|"last"|"previous"|"next"|"undo"|"clear"|"draw"|"flip"|"history"|"position"|"room"|"actions"|"flag"|"file"|"check"|"monitor";
const paths: Record<IconName,ReactNode> = {
  home:<><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/></>,
  game:<><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 12h18M12 3v18"/><path d="M5 5h5v5H5zM14 14h5v5h-5z" fill="currentColor" stroke="none"/></>,
  settings:<><path d="m10 3-.7 2.5-2 .9-2.3-1.3-2 3.5 1.9 1.6v2.6L3 15l2 3.5 2.3-1.3 2 .9L10 21h4l.7-2.9 2-.9 2.3 1.3 2-3.5-1.9-2.2v-2.6L21 8.6 19 5l-2.3 1.3-2-.9L14 3Z"/><circle cx="12" cy="12" r="3"/></>,
  download:<><path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/></>,
  "arrow-right":<path d="M4 12h15m-6-6 6 6-6 6"/>,
  "arrow-left":<path d="M20 12H5m6-6-6 6 6 6"/>,
  first:<><path d="M5 5v14m13-13-8 6 8 6Z"/></>,
  last:<><path d="M19 5v14M6 6l8 6-8 6Z"/></>,
  previous:<path d="m15 5-7 7 7 7"/>,
  next:<path d="m9 5 7 7-7 7"/>,
  undo:<><path d="M9 6 4 11l5 5M4 11h10a5 5 0 0 1 0 10" /></>,
  clear:<path d="m6 6 12 12M18 6 6 18"/>,
  draw:<><path d="M5 19 19 5M9 5h10v10"/></>,
  flip:<><path d="M8 3v17m-4-4 4 4 4-4M16 21V4m-4 4 4-4 4 4"/></>,
  history:<><path d="M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1"/></>,
  position:<><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>,
  room:<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v2"/></>,
  actions:<><path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="2" fill="var(--icon-bg,#17232f)"/><circle cx="16" cy="12" r="2" fill="var(--icon-bg,#17232f)"/><circle cx="10" cy="17" r="2" fill="var(--icon-bg,#17232f)"/></>,
  flag:<><path d="M5 21V4c5-4 9 4 15 0v11c-6 4-11-4-15 0"/></>,
  file:<><path d="M6 3h8l4 4v14H6Z M14 3v5h4M9 13h6m-6 4h6"/></>,
  check:<path d="m5 12 4 4L19 6"/>,
  monitor:<><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/></>,
};
export function Icon({name,size=20}:{name:IconName;size?:number}) {
  return <svg className="ui-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
