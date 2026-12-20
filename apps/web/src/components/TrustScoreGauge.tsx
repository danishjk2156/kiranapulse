"use client";

interface TrustScoreGaugeProps {
  score: number;
  tier: string;
  size?: number;
}

export function TrustScoreGauge({ score, tier, size = 76 }: TrustScoreGaugeProps) {
  const clamped = Math.max(300, Math.min(900, score));
  const pct = (clamped - 300) / 600;
  const strokeWidth = 7;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct);

  const strokeColor =
    tier === "Tier-A"
      ? "#0F5C4D"
      : tier === "Tier-B"
        ? "#D97706"
        : "#4B5563";

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Cashflow Trust Score ${clamped} out of 900, ${tier}`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#E8F3F0"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-150"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="tabular-nums text-sm font-extrabold leading-none text-[#111827]">
          {clamped}
        </span>
        <span className="mt-0.5 whitespace-nowrap text-[10px] font-semibold uppercase tracking-wide text-[#4B5563]">
          {tier}
        </span>
      </div>
    </div>
  );
}
