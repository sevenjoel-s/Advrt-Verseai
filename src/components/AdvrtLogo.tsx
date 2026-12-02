import React from 'react';

interface AdvrtLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  showTagline?: boolean;
}

export function AdvrtLogo({
  size = 'md',
  showWordmark = true,
  showTagline = false,
}: AdvrtLogoProps) {
  const iconDim = size === 'sm' ? 30 : size === 'lg' ? 46 : 36;
  const wordSize =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-3 shrink-0 select-none">
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="advrtPlayGrad" x1="10" y1="8" x2="52" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E90FF" />
            <stop offset="55%" stopColor="#0B2D6B" />
            <stop offset="100%" stopColor="#8A2BE2" />
          </linearGradient>
          <linearGradient id="advrtOrbitGrad" x1="4" y1="42" x2="58" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F4B400" />
            <stop offset="100%" stopColor="#FFD86B" />
          </linearGradient>
        </defs>
        {/* Play Triangle Body */}
        <path
          d="M14 14.5C14 10.6 18.3 8.2 21.7 10.2L49.5 26.7C52.8 28.7 52.8 33.5 49.5 35.5L21.7 52C18.3 54 14 51.6 14 47.7V14.5Z"
          fill="url(#advrtPlayGrad)"
          stroke="#1E90FF"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        {/* Upward Growth Bars inside Play Button */}
        <rect x="20" y="34" width="3.5" height="9" rx="1" fill="#FFFFFF" />
        <rect x="25.5" y="29" width="3.5" height="14" rx="1" fill="#F4B400" />
        <rect x="31" y="24" width="3.5" height="19" rx="1" fill="#FFFFFF" />
        <rect x="36.5" y="19" width="3.5" height="24" rx="1" fill="#F4B400" />
        {/* Gold Orbit Swoosh */}
        <path
          d="M6 34C9 48 31 52 54 33"
          stroke="url(#advrtOrbitGrad)"
          strokeWidth="4"
          strokeLinecap="round"
        />
        {/* Floating AI Pixel Sparks */}
        <rect x="46" y="7" width="4" height="4" rx="0.8" fill="#1E90FF" />
        <rect x="52" y="11" width="4.5" height="4.5" rx="0.8" fill="#F4B400" />
        <rect x="48" y="16" width="3.5" height="3.5" rx="0.8" fill="#8A2BE2" />
      </svg>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span className={`font-display font-bold tracking-tight whitespace-nowrap ${wordSize}`}>
            <span className="text-white">Advrt</span>{' '}
            <span className="text-[#1E90FF]">Verse</span>{' '}
            <span className="text-[#F4B400]">AI</span>
          </span>
          {showTagline && (
            <span className="text-[11px] text-slate-400 tracking-wide mt-1 whitespace-nowrap">
              Create · Advertise · Grow
            </span>
          )}
        </div>
      )}
    </div>
  );
}
