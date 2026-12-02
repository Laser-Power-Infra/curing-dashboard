"use client";
// First-visit guided tour in a native <dialog>. Shown once per browser; the button opens it again.
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";

const SEEN = "curing.homeTourSeen";
const STEPS = [
  {
    title: "What a card means",
    body: "Each card is one drum. It shows the next job and the time limit.",
  },
  {
    title: "Red = late",
    body: "Red means late – act now. Yellow means due within 2 h. Green means on track.",
  },
  {
    title: "Tap here when you load the drum",
    body: "Tap the big button on the card when you load the drum. Do the same after every step.",
  },
  {
    title: "Your alerts",
    body: "When a drum is late, WhatsApp alerts go out. On the card, ✔ shows who was told and ⏳ who is told next.",
  },
];
const BTN = "inline-flex items-center justify-center rounded-md px-4 text-base font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

export function Tour() {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const open = () => {
    setStep(0);
    dialog.current?.showModal();
  };

  useEffect(() => {
    try {
      if (localStorage.getItem(SEEN)) return;
      localStorage.setItem(SEEN, "1");
    } catch {
      return; // storage blocked: do not pop up on every visit
    }
    dialog.current?.showModal();
  }, []);

  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  return (
    <>
      <button type="button" onClick={open} className={`${BTN} min-h-11 border border-slate-300 bg-white !text-sm text-slate-800 hover:bg-slate-50`}>
        {t("Show tour")}
      </button>
      <dialog ref={dialog} aria-labelledby="tour-title" className="m-auto w-[min(92vw,26rem)] rounded-xl bg-white p-0 text-slate-900 shadow-xl backdrop:bg-black/50">
        <div className="space-y-4 p-5">
          <p className="text-sm font-medium text-slate-600">
            {step + 1} / {STEPS.length}
          </p>
          <h2 id="tour-title" className="text-xl font-semibold">
            {t(s.title)}
          </h2>
          <p className="text-lg leading-7">{t(s.body)}</p>
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" onClick={() => dialog.current?.close()} className={`${BTN} min-h-12 text-slate-700 hover:bg-slate-100`}>
              {t("Close")}
            </button>
            <div className="flex gap-2">
              {step > 0 && (
                <button type="button" onClick={() => setStep(step - 1)} className={`${BTN} min-h-12 border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
                  {t("Back")}
                </button>
              )}
              <button type="button" autoFocus onClick={() => (last ? dialog.current?.close() : setStep(step + 1))} className={`${BTN} min-h-12 bg-blue-700 text-(--on-solid) hover:bg-blue-800`}>
                {t(last ? "Got it" : "Next")}
              </button>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
