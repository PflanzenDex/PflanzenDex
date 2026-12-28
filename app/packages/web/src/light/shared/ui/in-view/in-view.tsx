import { useEffect, useRef, type ReactNode } from "react";

/** The refusal comes into view: on a short phone the sheet ends at the button, so the text below it would stay unseen (P-10). */
export function InView({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  return <div ref={ref}>{children}</div>;
}
