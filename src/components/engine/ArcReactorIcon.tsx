'use client';

import React from 'react';
import { motion } from 'framer-motion';

interface ArcReactorIconProps {
  onClick: () => void;
  highlighted?: boolean;
}

export const ArcReactorIcon: React.FC<ArcReactorIconProps> = ({
  onClick,
  highlighted = false,
}) => {
  const size = 80;
  const cx = size / 2;
  const cy = size / 2;

  // Colors
  const activeColor = '#00f3ff';
  const dimColor = 'rgba(0,243,255,0.35)';
  const glowColor = highlighted ? '#00f3ff' : 'rgba(0,243,255,0.6)';

  return (
    <motion.button
      onClick={onClick}
      whileHover={{ scale: 1.1 }}
      whileTap={{ scale: 0.92 }}
      className="relative cursor-pointer pointer-events-auto select-none"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="shrink-0"
      >
        <defs>
          {/* Core glow gradient */}
          <radialGradient id="arcCoreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={highlighted ? '#00f3ff' : 'rgba(0,243,255,0.6)'} stopOpacity={highlighted ? 0.7 : 0.3} />
            <stop offset="50%" stopColor={highlighted ? 'rgba(0,243,255,0.3)' : 'rgba(0,243,255,0.1)'} />
            <stop offset="100%" stopColor="transparent" stopOpacity="0" />
          </radialGradient>
          {/* Big bloom filter */}
          <filter id="arcBloom">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {/* Small glow filter */}
          <filter id="arcSoftGlow">
            <feGaussianBlur stdDeviation="1.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Big background glow aura */}
        <circle cx={cx} cy={cy} r={cx + 4} fill="url(#arcCoreGlow)">
          <animate
            attributeName="r"
            values={`${cx - 2};${cx + (highlighted ? 10 : 4)};${cx - 2}`}
            dur={highlighted ? '0.6s' : '2.5s'}
            repeatCount="indefinite"
          />
        </circle>

        {/* Outer thick ring — dashed, fast rotation */}
        <circle
          cx={cx} cy={cy} r={cx - 4}
          fill="none"
          stroke={highlighted ? activeColor : dimColor}
          strokeWidth="2"
          strokeDasharray="4 6"
          opacity={0.9}
        >
          <animateTransform
            attributeName="transform" type="rotate"
            from={`0 ${cx} ${cy}`} to={`360 ${cx} ${cy}`}
            dur={highlighted ? '3s' : '8s'}
            repeatCount="indefinite"
          />
        </circle>

        {/* Mid-outer ring — thin dashed, opposite direction */}
        <circle
          cx={cx} cy={cy} r={cx - 8}
          fill="none"
          stroke={highlighted ? activeColor : dimColor}
          strokeWidth="1.2"
          strokeDasharray="2 5"
          opacity={0.7}
        >
          <animateTransform
            attributeName="transform" type="rotate"
            from={`360 ${cx} ${cy}`} to={`0 ${cx} ${cy}`}
            dur={highlighted ? '4s' : '10s'}
            repeatCount="indefinite"
          />
        </circle>

        {/* Mid-inner ring — solid */}
        <circle
          cx={cx} cy={cy} r={cx - 12}
          fill="none"
          stroke={highlighted ? activeColor : dimColor}
          strokeWidth="1.5"
          opacity={0.5}
        >
          <animateTransform
            attributeName="transform" type="rotate"
            from={`0 ${cx} ${cy}`} to={`360 ${cx} ${cy}`}
            dur={highlighted ? '5s' : '12s'}
            repeatCount="indefinite"
          />
        </circle>

        {/* Radial spokes — 8 lines from inner ring outward */}
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, i) => {
          const rad = (angle * Math.PI) / 180;
          const x1 = cx + (cx - 12) * Math.cos(rad);
          const y1 = cy + (cx - 12) * Math.sin(rad);
          const x2 = cx + (cx - 4) * Math.cos(rad);
          const y2 = cy + (cx - 4) * Math.sin(rad);
          return (
            <line
              key={i}
              x1={x1} y1={y1} x2={x2} y2={y2}
              stroke={highlighted ? activeColor : dimColor}
              strokeWidth="1"
              opacity={highlighted ? 0.9 : 0.3}
            >
              <animate
                attributeName="opacity"
                values={`${0.2 + i * 0.05};${0.8 + i * 0.05};${0.2 + i * 0.05}`}
                dur={`${1.5 + i * 0.2}s`}
                repeatCount="indefinite"
              />
            </line>
          );
        })}

        {/* Inner triangluar/polygon detail — 6-sided */}
        {[0, 60, 120, 180, 240, 300].map((angle, i) => {
          const rad = (angle * Math.PI) / 180;
          const x = cx + (cx - 16) * Math.cos(rad);
          const y = cy + (cx - 16) * Math.sin(rad);
          return (
            <circle
              key={`dot-${i}`}
              cx={x} cy={y} r="2"
              fill={highlighted ? activeColor : dimColor}
              filter="url(#arcSoftGlow)"
            >
              <animate attributeName="opacity" values="0.3;1;0.3" dur={`${1 + i * 0.15}s`} repeatCount="indefinite" />
            </circle>
          );
        })}

        {/* Core — bright center with bloom */}
        <circle cx={cx} cy={cy} r={highlighted ? 7 : 5} fill={glowColor} filter="url(#arcBloom)">
          <animate
            attributeName="r"
            values={highlighted ? '5;9;5' : '4;6;4'}
            dur={highlighted ? '0.5s' : '1.8s'}
            repeatCount="indefinite"
          />
        </circle>
        <circle cx={cx} cy={cy} r={highlighted ? 4 : 3} fill="#fff" opacity={0.9}>
          <animate
            attributeName="r"
            values={highlighted ? '3;5;3' : '2.5;3.5;2.5'}
            dur={highlighted ? '0.5s' : '1.8s'}
            repeatCount="indefinite"
          />
        </circle>
        {/* White hot center */}
        <circle cx={cx} cy={cy} r={1.5} fill="#fff" opacity={highlighted ? 1 : 0.8} />
      </svg>
    </motion.button>
  );
};
