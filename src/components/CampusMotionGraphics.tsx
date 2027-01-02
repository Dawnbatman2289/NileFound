/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Lightweight, bespoke SVG illustrations with calm single-run CSS motion.
 * Preserves NileFound's Warm Campus Notice Board stationery palette, runs strictly
 * under prefers-reduced-motion: no-preference, and settles cleanly in final state.
 */

import React from 'react';

/** Compact 26x26 stationery crest mark for the Navbar home button. */
export const BrandStampMark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    width="26"
    height="26"
    viewBox="0 0 26 26"
    fill="none"
    aria-hidden="true"
    focusable="false"
    className={`shrink-0 ${className}`}
  >
    <rect width="26" height="26" rx="7" fill="#0F6E6E" />
    <rect x="3" y="3" width="20" height="20" rx="5" stroke="#FAF6EF" strokeOpacity="0.24" strokeWidth="1" />
    <rect x="6.5" y="7.5" width="13" height="12.5" rx="2.5" fill="#FAF6EF" fillOpacity="0.96" />
    <circle cx="13" cy="6.75" r="2.25" fill="#E8A317" stroke="#0F6E6E" strokeWidth="1" />
    <path
      d="M10 13.75l2.1 2.1L16.25 11.7"
      stroke="#0F6E6E"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Calm 156x84 desktop editorial board scene for FeedHeroBanner (hidden on mobile). */
export const NoticeBoardHeroGraphic: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    width="156"
    height="84"
    viewBox="0 0 156 84"
    fill="none"
    aria-hidden="true"
    focusable="false"
    className={`shrink-0 select-none ${className}`}
  >
    <rect
      x="2"
      y="4"
      width="152"
      height="76"
      rx="12"
      className="fill-[#F3ECE0] dark:fill-[#161512] stroke-[#D2C9BC] dark:stroke-[#3E3931]"
      strokeWidth="1"
    />

    {/* Lost notice card (left) */}
    <g className="mg-card-left">
      <rect
        x="14"
        y="16"
        width="48"
        height="52"
        rx="7"
        className="fill-[#FFFFFF] dark:fill-[#1E1C18] stroke-[#E8A317] dark:stroke-[#875F12]"
        strokeWidth="1.25"
      />
      <rect x="20" y="25" width="22" height="5" rx="2.5" className="fill-[#FEF7E9] dark:fill-[#2B210A]" />
      <rect x="20" y="34" width="34" height="3.5" rx="1.75" className="fill-[#C4BBAF] dark:fill-[#4D473E]" />
      <rect x="20" y="41" width="26" height="3.5" rx="1.75" className="fill-[#DCD4C8] dark:fill-[#3A352E]" />
      <rect x="20" y="51" width="18" height="4" rx="2" className="fill-[#E8A317]/45" />
      <circle cx="38" cy="16" r="3" fill="#E8A317" />
    </g>

    {/* Curved dashed reunion trail drawing from Lost -> Found */}
    <path
      d="M65 39C73 24 85 24 93 39"
      className="mg-draw-path stroke-[#0F6E6E] dark:stroke-[#3BB5B5]"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeDasharray="4 4"
    />

    {/* Found notice card (right) */}
    <g className="mg-card-right mg-hover-lift">
      <rect
        x="94"
        y="14"
        width="48"
        height="54"
        rx="7"
        className="fill-[#FFFFFF] dark:fill-[#1E1C18] stroke-[#2F7D4F] dark:stroke-[#1E5634]"
        strokeWidth="1.25"
      />
      <rect x="100" y="23" width="26" height="5" rx="2.5" className="fill-[#EDF7F1] dark:fill-[#0E2417]" />
      <rect x="100" y="33" width="34" height="3.5" rx="1.75" className="fill-[#C4BBAF] dark:stroke-[#4D473E] dark:fill-[#4D473E]" />
      <rect x="100" y="40" width="28" height="3.5" rx="1.75" className="fill-[#DCD4C8] dark:fill-[#3A352E]" />
      <rect x="100" y="51" width="22" height="4" rx="2" className="fill-[#2F7D4F]/40" />
      <circle cx="118" cy="14" r="3" fill="#0F6E6E" />
      <g className="mg-pop-badge">
        <circle cx="137" cy="61" r="9" fill="#2F7D4F" />
        <path
          d="M133 61.2l2.6 2.6 5.2-5.4"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </g>
  </svg>
);

/** Calm 116x84 empty-state illustration with a one-time settling magnifying lens. */
export const EmptyBoardMotionGraphic: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    width="116"
    height="84"
    viewBox="0 0 116 84"
    fill="none"
    aria-hidden="true"
    focusable="false"
    className={`mx-auto select-none ${className}`}
  >
    <rect
      x="16"
      y="14"
      width="62"
      height="54"
      rx="9"
      transform="rotate(-5 16 14)"
      className="fill-[#F2EBE0] dark:fill-[#221F1B] stroke-[#D2C9BC] dark:stroke-[#3E3931]"
      strokeWidth="1"
    />
    <rect
      x="30"
      y="12"
      width="60"
      height="58"
      rx="9"
      className="fill-[#FFFFFF] dark:fill-[#1E1C18] stroke-[#C4BBAF] dark:stroke-[#4A433A]"
      strokeWidth="1.25"
    />
    <circle cx="60" cy="12" r="3.2" fill="#0F6E6E" />
    <rect x="40" y="26" width="24" height="5" rx="2.5" className="fill-[#E7F3F3] dark:fill-[#0D2D2D]" />
    <rect x="40" y="36" width="38" height="4" rx="2" className="fill-[#D6CEC2] dark:fill-[#49433B]" />
    <rect x="40" y="45" width="30" height="4" rx="2" className="fill-[#E5DED2] dark:fill-[#38332C]" />
    <rect x="40" y="54" width="20" height="4" rx="2" className="fill-[#E5DED2] dark:fill-[#38332C]" />

    <g className="mg-lens-sweep">
      <circle
        cx="78"
        cy="50"
        r="15"
        className="fill-[#E7F3F3]/75 dark:fill-[#0D2D2D]/80 stroke-[#0F6E6E] dark:stroke-[#3BB5B5]"
        strokeWidth="2.5"
      />
      <path
        d="M89 61l10 10"
        className="stroke-[#0F6E6E] dark:stroke-[#3BB5B5]"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M72 44.5a7.5 7.5 0 019.5-1"
        stroke="#FFFFFF"
        strokeOpacity="0.85"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </g>
  </svg>
);

/** Step-specific 240x82 motion graphic for GuideAndWhatsNewModal onboarding steps. */
export const OnboardingStepGraphic: React.FC<{ step: number; className?: string }> = ({
  step,
  className = '',
}) => {
  if (step === 2) {
    return (
      <svg
        width="240"
        height="82"
        viewBox="0 0 240 82"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className={`w-full max-w-[240px] h-auto mx-auto select-none ${className}`}
      >
        <rect
          x="14"
          y="10"
          width="212"
          height="62"
          rx="12"
          className="fill-[#FAF6EF] dark:fill-[#1A1815] stroke-[#D2C9BC] dark:stroke-[#3E3931]"
        />
        <g className="mg-card-left">
          <rect
            x="38"
            y="24"
            width="82"
            height="34"
            rx="8"
            className="fill-[#FFFFFF] dark:fill-[#1E1C18] stroke-[#C4BBAF] dark:stroke-[#4A433A]"
          />
          <rect x="48" y="34" width="38" height="4" rx="2" className="fill-[#0F6E6E]/45 dark:fill-[#3BB5B5]/50" />
          <rect x="48" y="43" width="58" height="4" rx="2" className="fill-[#D6CEC2] dark:fill-[#49433B]" />
        </g>
        <path
          d="M124 41h24"
          className="mg-draw-path stroke-[#0F6E6E] dark:stroke-[#3BB5B5]"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="4 4"
        />
        <g className="mg-pop-badge">
          <path
            d="M174 20l18 6v14c0 11.5-7.4 19.6-18 23-10.6-3.4-18-11.5-18-23V26l18-6z"
            className="fill-[#E7F3F3] dark:fill-[#0D2D2D] stroke-[#0F6E6E] dark:stroke-[#3BB5B5]"
            strokeWidth="1.75"
          />
          <path
            d="M167 41l4.8 4.8 9.2-9.6"
            className="stroke-[#0F6E6E] dark:stroke-[#3BB5B5]"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    );
  }

  if (step === 3) {
    return (
      <svg
        width="240"
        height="82"
        viewBox="0 0 240 82"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className={`w-full max-w-[240px] h-auto mx-auto select-none ${className}`}
      >
        <rect
          x="14"
          y="10"
          width="212"
          height="62"
          rx="12"
          className="fill-[#FAF6EF] dark:fill-[#1A1815] stroke-[#D2C9BC] dark:stroke-[#3E3931]"
        />
        <g className="mg-card-left">
          <rect
            x="34"
            y="21"
            width="64"
            height="28"
            rx="8"
            className="fill-[#FFFFFF] dark:fill-[#1E1C18] stroke-[#C4BBAF] dark:stroke-[#4A433A]"
          />
          <rect x="44" y="31" width="38" height="3.5" rx="1.75" className="fill-[#C4BBAF] dark:fill-[#554E44]" />
          <rect x="44" y="38" width="26" height="3.5" rx="1.75" className="fill-[#DCD4C8] dark:fill-[#3A352E]" />
        </g>
        <g className="mg-card-right">
          <rect
            x="142"
            y="33"
            width="64"
            height="28"
            rx="8"
            className="fill-[#E7F3F3] dark:fill-[#0D2D2D] stroke-[#0F6E6E]/55 dark:stroke-[#3BB5B5]/55"
          />
          <rect x="152" y="43" width="38" height="3.5" rx="1.75" className="fill-[#0F6E6E]/55 dark:fill-[#3BB5B5]/60" />
          <rect x="152" y="50" width="28" height="3.5" rx="1.75" className="fill-[#0F6E6E]/35 dark:fill-[#3BB5B5]/35" />
        </g>
        <path
          d="M101 35c8 0 11 12 38 12"
          className="mg-draw-path stroke-[#2F7D4F] dark:stroke-[#75CE9A]"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeDasharray="4 4"
        />
        <g className="mg-pop-badge">
          <circle cx="120" cy="41" r="11" fill="#2F7D4F" />
          <path
            d="M115 41.2l3.2 3.2 6.4-6.6"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    );
  }

  return (
    <svg
      width="240"
      height="82"
      viewBox="0 0 240 82"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`w-full max-w-[240px] h-auto mx-auto select-none ${className}`}
    >
      <rect
        x="14"
        y="10"
        width="212"
        height="62"
        rx="12"
        className="fill-[#FAF6EF] dark:fill-[#1A1815] stroke-[#D2C9BC] dark:stroke-[#3E3931]"
      />
      <g className="mg-card-left">
        <rect
          x="36"
          y="20"
          width="82"
          height="42"
          rx="8"
          className="fill-[#FFFFFF] dark:fill-[#1E1C18] stroke-[#C4BBAF] dark:stroke-[#4A433A]"
        />
        <rect x="44" y="28" width="28" height="24" rx="5" className="fill-[#EDF7F1] dark:fill-[#0E2417]" />
        <path
          d="M49 46l6-6 4 4 4-3 5 5"
          className="stroke-[#2F7D4F] dark:stroke-[#75CE9A]"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="78" y="30" width="32" height="4" rx="2" className="fill-[#C4BBAF] dark:fill-[#554E44]" />
        <rect x="78" y="38" width="24" height="4" rx="2" className="fill-[#DCD4C8] dark:fill-[#3A352E]" />
        <rect x="78" y="46" width="18" height="4" rx="2" className="fill-[#E8A317]/60" />
      </g>
      <path
        d="M122 41h24"
        className="mg-draw-path stroke-[#0F6E6E] dark:stroke-[#3BB5B5]"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="4 4"
      />
      <g className="mg-card-right">
        <rect
          x="150"
          y="26"
          width="54"
          height="30"
          rx="8"
          className="fill-[#FEF7E9] dark:fill-[#2B210A] stroke-[#E8A317] dark:stroke-[#875F12]"
          strokeWidth="1.25"
        />
        <text
          x="177"
          y="46"
          textAnchor="middle"
          fontSize="13"
          fontWeight="700"
          fontFamily="var(--font-body)"
          className="fill-[#7A5000] dark:fill-[#F9CF7C]"
        >
          30s
        </text>
      </g>
    </svg>
  );
};

/** 44x44 architectural shield crest with subtle one-time stroke draw for LoginPage. */
export const CampusShieldGraphic: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    width="44"
    height="44"
    viewBox="0 0 44 44"
    fill="none"
    aria-hidden="true"
    focusable="false"
    className={`shrink-0 select-none ${className}`}
  >
    <rect width="44" height="44" rx="12" className="fill-[#E7F3F3] dark:fill-[#0D2D2D]" />
    <path
      d="M22 9l12 4v9.5c0 7.7-5 13-12 15.5-7-2.5-12-7.8-12-15.5V13l12-4z"
      className="mg-draw-path stroke-[#0F6E6E] dark:stroke-[#3BB5B5]"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path
      d="M17.2 22.4l3.3 3.3 6.5-6.7"
      className="mg-pop-badge stroke-[#0F6E6E] dark:stroke-[#3BB5B5]"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
