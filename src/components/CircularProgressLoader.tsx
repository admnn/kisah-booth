"use client";

import React from "react";

interface CircularProgressLoaderProps {
  percent: number;
  label?: string;
  dark?: boolean;
  size?: "sm" | "md";
}

export function CircularProgressLoader({
  percent,
  label,
  dark = true,
  size = "md",
}: CircularProgressLoaderProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const boxClass = size === "sm" ? "w-14 h-14" : "w-20 h-20";
  const textClass = size === "sm" ? "text-xs" : "text-sm";

  return (
    <div className="flex flex-col items-center justify-center gap-2.5 select-none">
      <div className={`relative ${boxClass} flex items-center justify-center`}>
        {/* Lingkaran dasar */}
        <div
          className={`absolute inset-0 rounded-full border-[3px] ${
            dark ? "border-white/20" : "border-[#C6B18E]/35"
          }`}
        />
        {/* Lingkaran berputar */}
        <div
          className={`absolute inset-0 rounded-full border-[3px] border-transparent animate-spin ${
            dark
              ? "border-t-white border-r-white/75"
              : "border-t-[#1C1917] border-r-[#1C1917]/70"
          }`}
          style={{ animationDuration: "0.75s" }}
        />
        {/* Persentase di dalam lingkaran */}
        <span
          className={`relative z-10 ${textClass} font-bold tracking-tight tabular-nums ${
            dark ? "text-white" : "text-[#1C1917]"
          }`}
        >
          {clamped}%
        </span>
      </div>
      {label && (
        <p
          className={`text-xs font-medium tracking-wide ${
            dark ? "text-white/90" : "text-[#1C1917]/85"
          }`}
        >
          {label}
        </p>
      )}
    </div>
  );
}
