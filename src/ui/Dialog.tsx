import { useLayoutEffect, useRef, type ReactNode } from "react";
const focusableSelector = 'button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])';
// Shared focus lifecycle, modal semantics and keyboard scope. It is intentionally
// the same DOM shape as the old dialog to preserve all existing CSS.
export function Dialog({label,onClose,className,children}:{
  label:string; onClose:()=>void; className?:string; children:ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useLayoutEffect(()=>{
    const previous = document.activeElement as HTMLElement | null;
    const root = ref.current!;
    const getItems = () => Array.from(root.querySelectorAll<HTMLElement>(focusableSelector)).filter(el=>el.getClientRects().length > 0);
    // Focus the dialog itself instead of a potentially destructive action.
    root.focus({preventScroll:true});
    const handleKey=(e:KeyboardEvent)=>{
      if (e.key==="Escape") {e.preventDefault();e.stopPropagation();closeRef.current();return;}
      if (e.key!=="Tab") return;
      const items=getItems();
      if (!items.length) {e.preventDefault();root.focus();return;}
      const active=document.activeElement;
      const first=items[0],last=items[items.length-1];
      if (e.shiftKey && (active===first || active===root || !root.contains(active))) {
        e.preventDefault();last.focus();
      } else if (!e.shiftKey && (active===last || active===root || !root.contains(active))) {
        e.preventDefault();first.focus();
      }
    };
    const keepFocus=(e:FocusEvent)=>{if (e.target instanceof Node && !root.contains(e.target)) root.focus({preventScroll:true});};
    root.addEventListener("keydown",handleKey);
    document.addEventListener("focusin",keepFocus);
    return ()=>{
      root.removeEventListener("keydown",handleKey);
      document.removeEventListener("focusin",keepFocus);
      if (previous?.isConnected) previous.focus({preventScroll:true});
    };
  },[]);
  return <div className="modal" onClick={onClose}>
    <div ref={ref} className={className} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onClick={e=>e.stopPropagation()}>
      {children}
    </div>
  </div>;
}
