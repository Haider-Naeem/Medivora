// src/components/MedivoraLogo.jsx
import React from 'react';

export function MedivoraIcon({ size = 36, className = '', strokeColor = '#00a3a3' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path
        d="M32 56C32 56 8 41 8 22C8 13.5 14.5 7 22.5 7C27.2 7 31 9.5 32 13C33 9.5 36.8 7 41.5 7C49.5 7 56 13.5 56 22C56 41 32 56 32 56Z"
        stroke={strokeColor}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 21V39M23 30H41"
        stroke={strokeColor}
        strokeWidth="5.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MedivoraLogo({ dark = false, size = 'md', centered = false }) {
  const iconSize = size === 'lg' ? 50 : size === 'sm' ? 32 : 40;
  const titleClass =
    size === 'lg'
      ? 'text-3xl sm:text-4xl font-extrabold tracking-tight'
      : size === 'sm'
      ? 'text-lg font-extrabold tracking-tight'
      : 'text-2xl font-extrabold tracking-tight';

  if (centered) {
    return (
      <div className="flex flex-col items-center text-center">
        <MedivoraIcon size={iconSize} strokeColor={dark ? '#2dd4bf' : '#009999'} />
        <span className={`${titleClass} mt-1 ${dark ? 'text-white' : 'text-[#0a2e52]'}`}>
          Medivora
        </span>
        <div className="flex items-center gap-2 mt-0.5">
          <span className={`h-px w-6 ${dark ? 'bg-teal-400/50' : 'bg-teal-400/70'}`} />
          <span
            className={`text-xs font-semibold tracking-wide ${
              dark ? 'text-teal-200' : 'text-[#0a4a6e]'
            }`}
          >
            Care. Track. Heal.
          </span>
          <span className={`h-px w-6 ${dark ? 'bg-teal-400/50' : 'bg-teal-400/70'}`} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5">
      <MedivoraIcon size={iconSize} strokeColor={dark ? '#2dd4bf' : '#009999'} />
      <div className="leading-tight">
        <div className={`${titleClass} ${dark ? 'text-white' : 'text-[#0a2e52]'}`}>
          Medivora
        </div>
        <div
          className={`text-[11px] font-semibold tracking-wide ${
            dark ? 'text-teal-200/90' : 'text-[#0a4a6e]'
          }`}
        >
          Care. Track. Heal.
        </div>
      </div>
    </div>
  );
}

export function HeartbeatLine({ className = '' }) {
  return (
    <svg
      viewBox="0 0 200 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path
        d="M2 24H48L58 10L68 38L78 6L88 34L96 24H132"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M158 34C158 34 142 24.5 142 15.5C142 11 145.5 7.5 149.8 7.5C153 7.5 156 9.5 158 12.2C160 9.5 163 7.5 166.2 7.5C170.5 7.5 174 11 174 15.5C174 24.5 158 34 158 34Z"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
