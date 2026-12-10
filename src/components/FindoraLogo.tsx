import React from 'react';

interface FindoraLogoProps {
  size?: number;
  className?: string;
}

export const FindoraLogo: React.FC<FindoraLogoProps> = ({ size = 34, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="findora-ring" x1="6" y1="6" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
        <linearGradient id="findora-pin" x1="21" y1="11" x2="21" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF334B" />
          <stop offset="100%" stopColor="#EF233C" />
        </linearGradient>
      </defs>

      {/* Outer detection reticle arcs */}
      <path
        d="M8 16A14 14 0 0 1 16 8"
        stroke="#22D3EE"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M27 7.6A14 14 0 0 1 34.4 15"
        stroke="#3B82F6"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.55"
      />

      {/* Magnifying glass lens */}
      <circle
        cx="21"
        cy="21"
        r="12.5"
        fill="#080F24"
        stroke="url(#findora-ring)"
        strokeWidth="2.4"
      />

      {/* Location marker inside the lens */}
      <path
        d="M21 12.2C17.4 12.2 14.5 15.1 14.5 18.6C14.5 23.2 21 29.5 21 29.5C21 29.5 27.5 23.2 27.5 18.6C27.5 15.1 24.6 12.2 21 12.2Z"
        fill="url(#findora-pin)"
      />
      {/* Intelligent focal core */}
      <circle cx="21" cy="18.6" r="2.6" fill="#050814" />
      <circle cx="21" cy="18.6" r="1.2" fill="#22D3EE" />

      {/* Magnifying glass handle */}
      <path
        d="M30.5 30.5L40.5 40.5"
        stroke="url(#findora-ring)"
        strokeWidth="3.8"
        strokeLinecap="round"
      />
      <path
        d="M34 34L39.5 39.5"
        stroke="#EF233C"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
};
