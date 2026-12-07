type LogoProps = { variant?: "full" | "mark"; showTagline?: boolean };

export default function OpposayLogo({ variant = "full", showTagline = false }: LogoProps) {
  const full = variant === "full";
  return (
    <span role="img" aria-label={full && showTagline ? "Opposay — Every side has a voice." : "Opposay"}
      className="inline-grid grid-cols-[auto_auto] items-center whitespace-nowrap font-sans text-[1.75rem] leading-none font-extrabold tracking-tight">
        <svg aria-hidden="true" viewBox="0 0 48 48" width="1em" height="1em" fill="currentColor">
          <path fillRule="evenodd" d="M24 1a23 23 0 1 1 0 46 23 23 0 1 1 0-46Zm0 7a6 6 0 0 0-6 6v1h5v2h-5v2h5v2h-5v2a6 6 0 0 0 12 0v-9a6 6 0 0 0-6-6Zm-11 14v1a11 11 0 0 0 9.5 10.9V37H18v2.5h12V37h-4.5v-3.1A11 11 0 0 0 35 23v-1h-2.5v1a8.5 8.5 0 0 1-17 0v-1Z" />
        </svg>
      {full && <span aria-hidden="true">pposay</span>}
      {full && showTagline && <span aria-hidden="true" className="col-start-2 mt-1 text-[11px] leading-tight font-medium tracking-normal">Every side has a voice.</span>}
    </span>
  );
}
