"use client";

import Image from "next/image";
import { useState } from "react";

const descriptions = {
  "hero-centerpiece": "An upward-looking face dissolves into constellations of gold dust.",
  "canyon-ideas": "A lone traveler follows a golden path through a vast canyon beneath a galaxy.",
  "mystic-forest": "Blue bioluminescent ferns light a forest clearing under a starry sky.",
};

export default function LandingScene({ scene }: { scene: keyof typeof descriptions }) {
  const [failed, setFailed] = useState(false);
  if (!failed) return <Image src={`/${scene}.png`} alt={descriptions[scene]} fill
    sizes={scene === "hero-centerpiece" ? "(min-width: 1024px) 60vw, 100vw" : "(min-width: 768px) 50vw, 100vw"}
    loading={scene === "hero-centerpiece" ? "eager" : "lazy"} onError={() => setFailed(true)} />;

  return <svg viewBox="0 0 800 360" preserveAspectRatio="xMidYMid slice" role="img" aria-label={descriptions[scene]} className="scene-fallback">
    <defs>
      <radialGradient id={scene}><stop stopColor={scene === "mystic-forest" ? "#31777b" : "#95683d"} /><stop offset="1" stopColor="#081221" /></radialGradient>
    </defs>
    <rect width="800" height="360" fill={`url(#${scene})`} />
    {Array.from({length: 95}, (_, i) => <circle key={i} cx={(i * 137) % 800} cy={(i * i * 11) % 310} r={i % 8 === 0 ? 2 : 1} fill="#f6dcaa" />)}
    {scene === "hero-centerpiece" && <path d="M246 360q81-69 78-126c-35-36-52-88-21-136 24-39 85-53 119-15l23 30 28 8-12 16 3 15-9 2c3 23-4 35-32 37q-5 44 78 169" fill="#09101b" stroke="#d9ad60" strokeWidth="2" />}
    {scene === "canyon-ideas" && <><path d="m0 40 110 40 92 100 108 38 88 74 149-96 101-88 152-76v328H0Z" fill="#111e2b" /><path d="M396 248q86 15-8 47t-30 65h97q-96-30-8-56t-51-56" fill="#d9ad60" /></>}
    {scene === "mystic-forest" && Array.from({length: 15}, (_, i) => <path key={i} d={`M${i*62-34} 360l33-85-16 3 30-68-12 3 16-58 23 70-12-6 26 70-14-8 31 79z`} fill={i%2 ? "#0c292e" : "#061721"} />)}
  </svg>;
}
