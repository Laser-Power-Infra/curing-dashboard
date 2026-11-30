"use client";
import { useEffect, useState } from "react";
import { fmtDuration } from "@/lib/format";

/** Time to (or past) the deadline, "2 h 15 m". Server renders the first value; then it ticks every minute. */
export function Countdown({ deadline, now }: { deadline: number; now: number }) {
  const text = (at: number) => fmtDuration(Math.abs(deadline - at) / 3_600_000);
  const [value, setValue] = useState(text(now));
  useEffect(() => {
    const id = setInterval(() => setValue(text(Date.now())), 60_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline]);
  return <span className="tabular-nums">{value}</span>;
}
