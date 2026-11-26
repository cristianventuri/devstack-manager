import { useEffect, useRef } from "react";
import type { Session } from "../api/types";
import { attachTerminal, fitTerminal } from "./terminals";

export function TerminalView({ session }: { session: Session }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const detach = attachTerminal(session.id, el, session.interactive);
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fitTerminal(session.id));
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      detach();
    };
  }, [session.id, session.interactive]);

  return <div ref={ref} className="absolute inset-0 py-2 pl-2" />;
}
