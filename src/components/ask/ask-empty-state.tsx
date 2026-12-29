"use client";

import { AskEmptyRestoringSkeleton } from "@/components/ask/ask-skeletons";

/** The app's logo ring without the monogram (mobile: VTLogo monogram={false}). */
function LogoRing() {
  return (
    <svg viewBox="0 0 48 48" className="mx-auto size-20" aria-hidden>
      <defs>
        <linearGradient id="ask-logo-ring" x1="0" y1="0.85" x2="1" y2="0.15">
          <stop offset="0" stopColor="#4C6EF5" />
          <stop offset="0.5" stopColor="#7C3AED" />
          <stop offset="1" stopColor="#F26D6D" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="23.2" fill="none" stroke="#F26D6D" strokeWidth="0.9" />
      <circle cx="24" cy="24" r="18.9" fill="none" stroke="url(#ask-logo-ring)" strokeWidth="6.2" />
      <circle cx="24" cy="24" r="15.8" fill="#070A23" />
      <circle cx="29.9" cy="15.6" r="2.1" fill="#F26D6D" />
    </svg>
  );
}

/** The welcome only: the moving questions sit with the composer (AskStarterRow). */
export function AskEmptyState({ isLoadingHistory }: { isLoadingHistory: boolean }) {
  if (isLoadingHistory) {
    return <AskEmptyRestoringSkeleton />;
  }

  return (
    // Sized by the space left above the questions, not the screen: a phone held sideways or an open
    // keyboard leaves too little for everything, so the ring and the line go and the heading stays whole.
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col items-center justify-center overflow-hidden px-5 text-center [container-type:size] sm:px-8">
      <div className="[@container(max-height:13rem)]:hidden">
        <LogoRing />
      </div>
      <h1 className="mt-5 text-xl [@container(max-height:13rem)]:mt-0 [@container(max-height:2rem)]:hidden font-semibold tracking-tight text-white sm:text-2xl md:text-3xl">What can I help with?</h1>
      <p className="mx-auto mt-2 max-w-md [@container(max-height:13rem)]:hidden text-sm leading-snug text-white/50 sm:mt-2.5 sm:text-base sm:leading-relaxed">
        Brokers, markets, sizing, charts, and projections. Ask in plain English.
      </p>
    </div>
  );
}
