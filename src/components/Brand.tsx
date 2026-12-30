import Link from "next/link";

export function LoopMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="12" cy="16" r="8.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="20" cy="16" r="8.5" fill="none" stroke="var(--hi)" strokeWidth="2.4" />
    </svg>
  );
}

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="LendLoop home">
      <LoopMark />
      <span>
        <b>Lend</b>
        <em>Loop</em>
      </span>
    </Link>
  );
}
