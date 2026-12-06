interface ParsLogoProps {
  className?: string;
}

export function ParsLogo({ className = "w-9 h-9" }: ParsLogoProps) {
  return (
    <img
      src="/pars-icon.png"
      alt="PARS Anadolu Parsı Simgesi"
      className={`object-cover rounded-xl ${className}`}
    />
  );
}
