import { useId } from "react";

interface ParsLogoProps {
  className?: string;
}

export function ParsLogo({ className = "w-9 h-9" }: ParsLogoProps) {
  const uid = useId();
  const bgId = `pars-bg-${uid}`;
  const goldId = `pars-gold-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      className={className}
      role="img"
      aria-label="PARS Anadolu Parsı Simgesi"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="55%" stopColor="#1E3A8A" />
          <stop offset="100%" stopColor="#1E40AF" />
        </linearGradient>
        <linearGradient id={goldId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="50%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>

      <rect width="128" height="128" rx="28" fill={`url(#${bgId})`} />
      <rect
        x="4"
        y="4"
        width="120"
        height="120"
        rx="24"
        fill="none"
        stroke={`url(#${goldId})`}
        strokeOpacity="0.38"
        strokeWidth="2"
      />

      {/* Kulaklar */}
      <path d="M27 42 C24 27 36 20 47 28 L44 45 Z" fill="#E2E8F0" />
      <path
        d="M31 39 C30 30 37 26 43 31 L41 41 Z"
        fill="#F59E0B"
        fillOpacity="0.85"
      />
      <path d="M101 42 C104 27 92 20 81 28 L84 45 Z" fill="#E2E8F0" />
      <path
        d="M97 39 C98 30 91 26 85 31 L87 41 Z"
        fill="#F59E0B"
        fillOpacity="0.85"
      />

      {/* Pars başı ana silüet */}
      <path
        d="M64 26 L86 32 L100 54 L94 82 L76 100 L64 104 L52 100 L34 82 L28 54 L42 32 Z"
        fill="#F8FAFC"
      />
      <path
        d="M64 26 L86 32 L100 54 L94 82 L76 100 L64 104 Z"
        fill="#CBD5E1"
        fillOpacity="0.35"
      />

      {/* Alın ve yanak benekleri */}
      <ellipse cx="64" cy="40" rx="2.6" ry="4.5" fill="#F59E0B" />
      <circle cx="53" cy="43" r="2.2" fill="#D97706" />
      <circle cx="75" cy="43" r="2.2" fill="#D97706" />
      <circle cx="40" cy="68" r="2.3" fill="#0F172A" fillOpacity="0.72" />
      <circle cx="37" cy="75" r="1.8" fill="#F59E0B" />
      <circle cx="88" cy="68" r="2.3" fill="#0F172A" fillOpacity="0.72" />
      <circle cx="91" cy="75" r="1.8" fill="#F59E0B" />

      {/* Kaş çizgileri */}
      <path d="M37 53 L55 58 L52 62 L35 57 Z" fill="#0F172A" />
      <path d="M91 53 L73 58 L76 62 L93 57 Z" fill="#0F172A" />

      {/* Odaklanmış kehribar gözler */}
      <path d="M40 59 L54 61 L51 67 L41 65 Z" fill="#0F172A" />
      <path
        d="M43 60.5 L52 62 L50 65.5 L43.5 64 Z"
        fill={`url(#${goldId})`}
      />
      <circle cx="47.5" cy="63" r="1.3" fill="#0F172A" />

      <path d="M88 59 L74 61 L77 67 L87 65 Z" fill="#0F172A" />
      <path
        d="M85 60.5 L76 62 L78 65.5 L84.5 64 Z"
        fill={`url(#${goldId})`}
      />
      <circle cx="80.5" cy="63" r="1.3" fill="#0F172A" />

      {/* Burun ve çene */}
      <path
        d="M60 56 L68 56 L66 74 L62 74 Z"
        fill="#CBD5E1"
        fillOpacity="0.6"
      />
      <path d="M56 74 L72 74 L64 83 Z" fill="#0F172A" />
      <path
        d="M64 83 L64 90 M64 90 Q56 94 50 89 M64 90 Q72 94 78 89"
        fill="none"
        stroke="#0F172A"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M54 96 L64 101 L74 96"
        fill="none"
        stroke={`url(#${goldId})`}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
