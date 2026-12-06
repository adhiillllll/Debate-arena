"use client";

import { useState } from "react";
import Link from "next/link";
import { FiActivity, FiArrowRight, FiArrowUpRight, FiCheckCircle, FiClock, FiFileText, FiHeadphones, FiMic, FiUsers } from "react-icons/fi";

const views = {
  Features: {
    transcript: "Capture English & Malayalam speech in real time.",
    arena: "Moderators, debaters & live audience voting.",
    verify: "AI checks claims against cited sources",
    rounds: "Timed opening, rebuttal & closing",
    report: "Automated post-debate audit",
  },
  "How it works": {
    transcript: "Speak during your turn and follow the live transcript.",
    arena: "Claim your handle and join as a speaker, moderator or voter.",
    verify: "Trace a claim back to its source",
    rounds: "Make your case, then respond",
    report: "Revisit the arguments and votes",
  },
  "Live Arena": {
    transcript: "Follow each speaker in English or Malayalam.",
    arena: "Moderators guide the floor while the audience listens and votes.",
    verify: "Review the live evidence queue",
    rounds: "Follow the shared round clock",
    report: "See how the audience voted",
  },
};

const tabs = ["Features", "How it works", "Live Arena"] as const;
const satellites = [
  { title: "Verify", key: "verify", icon: FiCheckCircle, position: "lg:col-start-2 lg:col-span-4 lg:row-start-1" },
  { title: "Rounds", key: "rounds", icon: FiClock, position: "lg:col-start-8 lg:col-span-4 lg:row-start-1" },
  { title: "Report", key: "report", icon: FiFileText, position: "lg:col-start-5 lg:col-span-4 lg:row-start-3" },
] as const;
const glass = "rounded-2xl border border-stone-900/10 bg-white/95 shadow-[0_12px_32px_rgba(15,23,42,0.06)]";
const primary = "inline-flex items-center justify-center gap-2 rounded-full bg-[#18181B] px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-700";

function DebateStage() {
  return (
    <svg viewBox="0 0 560 280" aria-hidden="true" className="h-full max-h-[34vh] w-full" strokeLinejoin="round" strokeLinecap="round">
      <defs>
        <radialGradient id="arena-floor-shadow">
          <stop stopColor="#141413" stopOpacity=".16" />
          <stop offset=".7" stopColor="#141413" stopOpacity=".08" />
          <stop offset="1" stopColor="#141413" stopOpacity="0" />
        </radialGradient>

        <g id="arena-station" stroke="#141413" strokeWidth="1.5">
          {/* A speaker in profile, with a bent sleeve and one hand extended. */}
          <path fill="#141413" d="M107 163l4-31q2-13 15-18l7-3 1-10q-8-5-8-17
            c0-11 7-18 18-17 10 0 15 7 15 15l4 8-4 2-1 8q-1 5-9 5l-1 8
            q13 7 16 20l6 7 15-5 4 5-20 12q-5 2-9-2l-5-5 2 24Z" />
          <path d="m132 112 10 9 6-8m-23 18 10 16 14 5" fill="none" stroke="#E7E5E0" />
          <path d="m154 84 2 .5m2 10.5-4 1" stroke="#F7F7F5" />

          {/* Faceted lectern with a fluted front and a narrow projecting lip. */}
          <path d="m111 164 46 12-3 45-29-8z" fill="#141413" />
          <path d="m157 176 46-17-17 53-32 9z" fill="#E7E5E0" />
          <path d="m163 175-5 42m13-45-7 43m15-46-8 44m16-47-10 45m18-48-12 45" fill="none" strokeWidth="1" />
          <path d="m103 161 49-16 59 11-55 21z" fill="#F7F7F5" />
          <path d="m103 161 53 16 55-21v5l-55 21-53-16z" fill="#E7E5E0" />

          {/* Inward-tilted display, inset bezel, keyboard deck and trackpad. */}
          <path d="m159 150 7-29 34 7-7 30z" fill="#141413" />
          <path d="m163 148 5-23 28 6-5 23z" fill="#E7E5E0" stroke="none" />
          <path d="m178 128-9 18m15-17-4 8" fill="none" stroke="#F7F7F5" strokeWidth="2" />
          <path d="m159 150 34 8-18 8-35-9z" fill="#F7F7F5" />
          <path d="m159 153 23 6-7 3-23-6z" fill="#141413" stroke="none" />
          <path d="m156 159 8 2" fill="none" strokeWidth="1" />

          {/* Gooseneck microphone, directed back toward the speaker. */}
          <ellipse cx="203" cy="156" rx="4.5" ry="1.5" fill="#141413" />
          <path d="M203 155v-30q0-7-6-10l-14-7" fill="none" strokeWidth="2" />
          <path d="m184 109-9-4" strokeWidth="4.8" />
        </g>

        <g id="arena-dialogue" fill="none" stroke="#141413">
          <path d="M172 94q19-22 41-14t37 5" strokeWidth=".9" opacity=".48" />
          <path d="M174 98h7l4-5 4 12 5-23 5 30 5-23 4 11 5-6 5 4h8q11 0 24-8" strokeWidth="1.9" />
          <circle cx="173" cy="98" r="1.7" fill="#141413" />
        </g>
      </defs>

      <ellipse cx="280" cy="242" rx="222" ry="25" fill="url(#arena-floor-shadow)" />
      <g stroke="#141413" strokeWidth="1.3">
        <path d="M66 218a214 29 0 0 0 428 0v8a214 29 0 0 1-428 0Z" fill="#141413" />
        <ellipse cx="280" cy="218" rx="214" ry="29" fill="#E7E5E0" />
        <path d="M83 211a197 26 0 0 0 394 0v6a197 26 0 0 1-394 0Z" fill="#E7E5E0" />
        <ellipse cx="280" cy="211" rx="197" ry="26" fill="#F7F7F5" />
        <ellipse cx="280" cy="211" rx="185" ry="21" fill="none" opacity=".26" strokeWidth=".85" />
      </g>

      <use href="#arena-station" />
      <g transform="translate(560 0) scale(-1 1)">
        <circle cx="126" cy="84" r="8" fill="#141413" />
        <use href="#arena-station" />
      </g>
      <use href="#arena-dialogue" />
      <use href="#arena-dialogue" transform="translate(560 0) scale(-1 1)" />

      <g transform="translate(280 86)" stroke="#141413" fill="none">
        <path d="M-28-15a32 32 0 0 0 0 30m56-30a32 32 0 0 1 0 30" opacity=".35" />
        <circle r="25" strokeDasharray="64 14.54" transform="rotate(-73)" opacity=".55" />
        <path d="m0-21 21 21L0 21-21 0Z" fill="#E7E5E0" strokeWidth="1.7" />
        <path d="m0-15 15 15L0 15-15 0Z" fill="#141413" />
        <path d="m-6 0 4 4 8-9" stroke="#F7F7F5" strokeWidth="2.4" />
      </g>
    </svg>
  );
}

export default function PublicLanding() {
  const [active, setActive] = useState<keyof typeof views>("Features");
  const copy = views[active];

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[#F7F7F5] px-6 py-5 font-sans text-[#141413] [color-scheme:light] sm:px-10 lg:h-dvh lg:overflow-hidden">
      <header className="mx-auto grid w-full max-w-[1440px] shrink-0 grid-cols-[1fr_auto] items-center gap-y-3 md:grid-cols-[1fr_auto_1fr]">
        <Link href="/" className="flex w-fit items-center gap-2.5 text-lg font-semibold tracking-tight">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-[#18181B] text-[11px] font-bold tracking-tight text-white">DA</span>
          Debate Arena
        </Link>
        <nav aria-label="Explore Debate Arena" className="col-span-2 row-start-2 flex flex-wrap items-center justify-center gap-x-4 text-sm sm:gap-x-7 md:col-span-1 md:col-start-2 md:row-start-1">
          {tabs.map(tab => (
            <button key={tab} type="button" onClick={() => setActive(tab)} aria-controls="arena-preview" aria-pressed={active === tab}
              className="cursor-pointer border-b border-transparent py-1.5 text-stone-600 hover:text-black aria-pressed:border-stone-900 aria-pressed:text-stone-950">
              {tab}
            </button>
          ))}
          <Link href="/login" className="py-1.5 text-stone-600 hover:text-black">Sign In</Link>
        </nav>
        <Link className={`${primary} col-start-2 row-start-1 justify-self-end md:col-start-3`} href="/signup">Get started <FiArrowUpRight aria-hidden="true" /></Link>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-6 py-8 lg:min-h-0 lg:gap-[2vh] lg:py-[2vh]">
        <section aria-labelledby="landing-heading" className="shrink-0 text-center">
          <h1 id="landing-heading" className="mx-auto max-w-2xl text-balance text-4xl leading-[1.06] font-semibold tracking-tight sm:text-5xl lg:text-[56px] lg:[@media(max-height:580px)]:max-w-none lg:[@media(max-height:580px)]:text-4xl">
            Structured debates for clearer truth.
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-pretty text-sm text-[#57534E] sm:text-base">
            Debate Arena brings timed multi-round debates, live bilingual transcription, and grounded AI fact-checking — all in one structured space.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Link className={primary} href="/signup">Get started free <FiArrowRight aria-hidden="true" /></Link>
            <Link className="rounded-full border border-stone-900/12 bg-white px-5 py-2.5 text-sm font-medium text-[#141413] hover:border-stone-400" href="/login">Sign in to arena</Link>
          </div>
        </section>

        <section id="arena-preview" aria-label={active} aria-live="polite" className="relative isolate grid w-full gap-3 sm:grid-cols-2 lg:max-h-[47vh] lg:min-h-0 lg:flex-1 lg:grid-cols-12 lg:grid-rows-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-x-2 lg:gap-y-0">
          <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 -z-10 hidden size-full lg:block">
            <g fill="none" stroke="#cececa" strokeWidth=".9">
              <ellipse cx="500" cy="150" rx="400" ry="114" transform="rotate(-6 500 150)" />
              <ellipse cx="500" cy="150" rx="319" ry="108" transform="rotate(8 500 150)" strokeDasharray="2 5" />
            </g>
          </svg>
          <div className="col-span-full flex h-[26vh] items-center justify-center lg:absolute lg:inset-x-[25%] lg:inset-y-[7%] lg:-z-10 lg:h-auto">
            <DebateStage />
          </div>
          <article className={`${glass} p-4 lg:col-span-3 lg:col-start-1 lg:row-start-2`}>
            <FiActivity size={21} aria-hidden="true" className="mb-2" />
            <h2 className="text-sm font-semibold">Live Bilingual Transcript</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#57534E]">{copy.transcript}</p>
          </article>
          <article className={`${glass} p-4 lg:col-span-3 lg:col-start-10 lg:row-start-2`}>
            <div className="mb-2 flex -space-x-1.5" aria-hidden="true">
              {[FiMic, FiUsers, FiHeadphones].map((Icon, i) => <span key={i} className="grid size-6 place-items-center rounded-full border border-white bg-stone-200 first:bg-stone-800 first:text-white last:bg-stone-300"><Icon size={12} /></span>)}
            </div>
            <h2 className="text-sm font-semibold">Role-Based Arena</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#57534E]">{copy.arena}</p>
          </article>
          <div className="col-span-full grid gap-2 sm:grid-cols-3 lg:contents">
            {satellites.map(({title, key, icon: Icon, position}) => (
              <article key={key} className={`${glass} ${position} flex items-center gap-2.5 px-4 py-2 lg:w-fit lg:justify-self-center`}>
                <Icon size={17} aria-hidden="true" className="shrink-0" />
                <div><h2 className="text-xs font-semibold">{title}</h2><p className="text-[11px] leading-snug text-[#57534E]">{copy[key]}</p></div>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-[1440px] shrink-0 flex-wrap items-center justify-between gap-2 border-t border-stone-900/10 pt-3 text-[11px] text-[#57534E]">
        <span>Built for structured 1v1 &amp; team debates · en-IN &amp; ml-IN</span>
        <span className="font-medium text-[#141413]">✦ Less noise. More proof.</span>
      </footer>
    </div>
  );
}
