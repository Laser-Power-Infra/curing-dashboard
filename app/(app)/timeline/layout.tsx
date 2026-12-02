// The Curing Control Tower keeps the MD's approved design: data-classic switches the new skin (globals.css) off for it.
import type { ReactNode } from "react";

export default function TimelineLayout({ children }: { children: ReactNode }) {
  return <div data-classic className="contents">{children}</div>;
}
