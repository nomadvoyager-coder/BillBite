export function ChaiwalaPortrait({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      className={className}
      role="img"
      aria-label="Chaiwala portrait"
    >
      <circle cx="40" cy="40" r="38" fill="#FCECD2" stroke="#D96B27" strokeWidth="3" />
      {/* Vest & collar */}
      <path d="M18 72 C20 56, 60 56, 62 72 Z" fill="#E69F24" />
      <path d="M32 58 L40 70 L48 58 Z" fill="#FFFDF9" />
      {/* Head */}
      <rect x="27" y="28" width="26" height="26" rx="11" fill="#D99862" />
      {/* Beard & Mustache */}
      <path d="M27 42 C27 56, 53 56, 53 42 C49 45, 31 45, 27 42 Z" fill="#1F1A17" />
      <path d="M31 43 Q40 48 49 43" stroke="#FFFDF9" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {/* Eyes */}
      <circle cx="34" cy="36" r="2.1" fill="#1F1A17" />
      <circle cx="46" cy="36" r="2.1" fill="#1F1A17" />
      {/* Turban */}
      <path d="M21 31 C20 14, 60 14, 59 31 C50 27, 30 27, 21 31 Z" fill="#E85D2A" />
      <path d="M25 22 Q40 16 55 24" stroke="#F5A623" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M34 11 L43 9 L46 17 L33 17 Z" fill="#F5A623" />
    </svg>
  );
}
