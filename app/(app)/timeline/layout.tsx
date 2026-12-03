// The Curing Control Tower keeps the MD's approved layout and fonts: data-classic limits the skin (globals.css) to its colours.
import type { ReactNode } from "react";

export default function TimelineLayout({ children }: { children: ReactNode }) {
  return <div data-classic className="contents">{children}</div>;
}
