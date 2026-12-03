export const Logo = ({ light = false, size = 32 }) => (
  <span className="inline-flex items-center gap-2" data-testid="brand-logo">
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="9" fill={light ? "#ffffff" : "#0f2744"} />
      <circle cx="20" cy="20" r="11" fill="none" stroke="#0d9488" strokeWidth="2" />
      <ellipse cx="20" cy="20" rx="5" ry="11" fill="none" stroke={light ? "#0f2744" : "#ffffff"} strokeWidth="1.4" opacity=".8" />
      <path d="M9 20h22" stroke={light ? "#0f2744" : "#ffffff"} strokeWidth="1.4" opacity=".8" />
      <path d="M12 29 L28 11" stroke="#0d9488" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="28" cy="11" r="2.6" fill="#0d9488" />
    </svg>
    <span className={`font-display text-xl font-semibold tracking-tight ${light ? "text-white" : "text-[#0f2744]"}`}>
      R<span className="text-[#0d9488]">2</span>MiLe
    </span>
  </span>
);
