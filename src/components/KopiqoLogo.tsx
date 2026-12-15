export function KopiqoLogo({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="512" height="512" rx="112" fill="#09090B" />
      <path
        d="M144 96C144 82.7452 154.745 72 168 72H296L384 160V416C384 429.255 373.255 440 360 440H168C154.745 440 144 429.255 144 416V96Z"
        fill="#FAFAFA"
      />
      <path
        d="M296 72L384 160H320C306.745 160 296 149.255 296 136V72Z"
        fill="#D4D4D8"
      />
      <rect x="180" y="128" width="80" height="18" rx="9" fill="#2563EB" />
      <path
        d="M196 204H232V270L292 204H336L266 280L340 376H294L238 300L232 307V376H196V204Z"
        fill="#09090B"
      />
      <circle cx="384" cy="396" r="56" fill="#2563EB" stroke="#09090B" strokeWidth="14" />
      <path
        d="M364 396L378 410L406 382"
        stroke="#FFFFFF"
        strokeWidth="14"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
