import React from "react";

interface IconProps {
  className?: string;
}

export function IconCamera({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="2.5" y="6.5" width="19" height="14" rx="4.5" fill="#FCE94F" stroke="currentColor" strokeWidth="2.2" />
      <path d="M7.5 6.5L9 4h6l1.5 2.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="13.5" r="3.8" fill="#FFFFFF" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="17.5" cy="9.5" r="1" fill="currentColor" />
    </svg>
  );
}

export function IconFrame({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="3" y="2.5" width="18" height="19" rx="3.5" fill="#B8F83B" stroke="currentColor" strokeWidth="2.2" />
      <rect x="6.5" y="6" width="11" height="5" rx="1.5" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.9" />
      <rect x="6.5" y="13" width="11" height="5" rx="1.5" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.9" />
    </svg>
  );
}

export function IconMic({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="8.5" y="2.5" width="7" height="11.5" rx="3.5" fill="#FCE94F" stroke="currentColor" strokeWidth="2.2" />
      <path d="M5 11.5a7 7 0 0 0 14 0" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M12 18.5V21.5M8.5 21.5h7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function IconPlay({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M7 5.2c0-1.1 1.2-1.8 2.2-1.2l10.2 6.8c.9.6.9 1.8 0 2.4L9.2 20c-1 .6-2.2-.1-2.2-1.2V5.2z" />
    </svg>
  );
}

export function IconVolumeOn({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M11 5.5L6.5 9H3.5a1.5 1.5 0 0 0-1.5 1.5v3A1.5 1.5 0 0 0 3.5 15h3L11 18.5v-13z" fill="#FCE94F" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M15.5 8.8a4.5 4.5 0 0 1 0 6.4M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function IconVolumeOff({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M11 5.5L6.5 9H3.5a1.5 1.5 0 0 0-1.5 1.5v3A1.5 1.5 0 0 0 3.5 15h3L11 18.5v-13z" fill="#E5E7EB" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M21 9.5l-5 5M16 9.5l5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function IconFlipCamera({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M20 11a8 8 0 0 0-13.6-5.7L4 7.5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 3.5v4h4" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 13a8 8 0 0 0 13.6 5.7L20 16.5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 16.5h4v4" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconTimer({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="12" cy="13.5" r="7.5" fill="#FCE94F" stroke="currentColor" strokeWidth="2.2" />
      <path d="M12 10v3.8l2.5 1.8M9.5 2.5h5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconSparkle({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M12 2.5C12.7 7.6 16.4 11.3 21.5 12C16.4 12.7 12.7 16.4 12 21.5C11.3 16.4 7.6 12.7 2.5 12C7.6 11.3 11.3 7.6 12 2.5Z"
        fill="#FCE94F"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconArrowLeft({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M19 12H5M11.5 5.5L5 12l6.5 6.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconArrowRight({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M5 12h14M12.5 5.5L19 12l-6.5 6.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
