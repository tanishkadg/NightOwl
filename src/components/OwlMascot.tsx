import React from 'react';

interface OwlMascotProps {
  mood?: 'calm' | 'celebrate' | 'thinking' | 'sleepy';
  size?: number;
  className?: string;
}

export const OwlMascot: React.FC<OwlMascotProps> = ({ mood = 'calm', size = 72, className = '' }) => {
  return (
    <div
      style={{ width: size, height: size }}
      className={`relative rounded-3xl overflow-hidden border border-[var(--border-hairline)] shadow-md shrink-0 bg-[#0d162a] ${
        mood === 'celebrate' ? 'ring-2 ring-[var(--accent)]/60' : ''
      } ${className}`}
      aria-hidden="true"
    >
      <img
        src="/nightowl-emblem.png"
        alt="NightOwl mascot"
        className="w-full h-full object-cover select-none"
        draggable={false}
      />
    </div>
  );
};
