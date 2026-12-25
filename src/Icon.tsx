import type { ReactNode } from "react";
export type IconName = "home"|"game"|"settings"|"first"|"last"|"previous"|"next"|"undo"|"clear"|"flip";
const paths: Record<IconName,ReactNode> = {
  home:<><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/></>,
  game:<><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 12h18M12 3v18"/><path d="M5 5h5v5H5zM14 14h5v5h-5z" fill="currentColor" stroke="none"/></>,
  settings:<><path d="m10 3-.7 2.5-2 .9-2.3-1.3-2 3.5 1.9 1.6v2.6L3 15l2 3.5 2.3-1.3 2 .9L10 21h4l.7-2.9 2-.9 2.3 1.3 2-3.5-1.9-2.2v-2.6L21 8.6 19 5l-2.3 1.3-2-.9L14 3Z"/><circle cx="12" cy="12" r="3"/></>,
  first:<><path d="M5 5v14m13-13-8 6 8 6Z"/></>,
  last:<><path d="M19 5v14M6 6l8 6-8 6Z"/></>,
  previous:<path d="m15 5-7 7 7 7"/>,
  next:<path d="m9 5 7 7-7 7"/>,
  undo:<><path d="M9 6 4 11l5 5M4 11h10a5 5 0 0 1 0 10" /></>,
  clear:<path d="m6 6 12 12M18 6 6 18"/>,
  flip:<><path d="M8 3v17m-4-4 4 4 4-4M16 21V4m-4 4 4-4 4 4"/></>,
};
export function Icon({name,size=20}:{name:IconName;size?:number}) {
  return <svg className="ui-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
