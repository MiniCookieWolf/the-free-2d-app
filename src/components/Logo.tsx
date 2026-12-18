export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="f2d-bg" x1="2" y1="1" x2="38" y2="39" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FF8A5C" />
          <stop offset="0.55" stopColor="#FF5D7A" />
          <stop offset="1" stopColor="#8B5CF6" />
        </linearGradient>
        <linearGradient id="f2d-stroke" x1="7" y1="31" x2="33" y2="8" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF7EC" />
          <stop offset="1" stopColor="#FFE6C7" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="37" height="37" rx="11" fill="url(#f2d-bg)" />
      <rect x="1.5" y="1.5" width="37" height="37" rx="11" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
      {/* stylised "2" brushstroke */}
      <path
        d="M11.4 14.2C12.4 10.9 15.2 9.3 18.7 9.3C22.7 9.3 25.6 11.7 25.6 15.2C25.6 18.3 23.2 20.3 19.8 22.4L14 25.9H26.4"
        stroke="url(#f2d-stroke)"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="29.9" cy="10.2" r="2" fill="#FFF7EC" opacity="0.9" />
      <circle cx="9.4" cy="31.2" r="1.3" fill="#FFF7EC" opacity="0.75" />
    </svg>
  );
}

export function BrandMark() {
  return (
    <div className="brand">
      <Logo size={30} />
      <div className="brand-text">
        <div className="brand-name">The Free 2D App</div>
      </div>
    </div>
  );
}
