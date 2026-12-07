interface MusakLogoProps {
  size?: number;
  className?: string;
}

export function MusakLogo({ size = 28, className = '' }: MusakLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 108 108"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <rect x="0" y="0" width="108" height="108" rx="22" ry="22" fill="#0D0F12" />
      <rect
        x="1"
        y="1"
        width="106"
        height="106"
        rx="21"
        ry="21"
        fill="none"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="2"
      />
      <g transform="translate(54 54) scale(1.12) translate(-54 -54)">
        <path
          d="M 55.08,50.89 L 55.66,51.00 L 56.25,51.17 L 56.83,51.43 L 57.39,51.78 L 57.90,52.23 L 58.34,52.76 L 58.71,53.39 L 58.97,54.10 L 59.13,54.88 L 59.16,55.71 L 59.06,56.59 L 58.81,57.49 L 58.42,58.39 L 57.87,59.27 L 57.17,60.10 L 56.33,60.86 L 55.34,61.51 L 54.23,62.03 L 53.02,62.39 L 51.72,62.57 L 50.36,62.55 L 48.98,62.32 L 47.61,61.85 L 46.28,61.16 L 45.05,60.24 L 43.94,59.10 L 43.00,57.76 L 42.26,56.25 L 41.75,54.60 L 41.49,52.84 L 41.52,51.01 L 41.84,49.14 L 42.45,47.29 L 43.36,45.50 L 44.54,43.82 L 45.98,42.30 L 47.64,40.98 L 49.49,39.90 L 51.49,39.09 L 53.58,38.58 L 55.72,38.40 L 57.85,38.54 L 59.93,39.02 L 61.90,39.83 L 63.71,40.96 L 65.32,42.38 L 66.67,44.07 L 67.74,45.97 L 68.49,48.06 L 68.90,50.28 L 68.94,52.57 L 68.62,54.88 L 67.92,57.15 L 66.85,59.33 L 65.45,61.36 L 63.72,63.18 L 61.71,64.75 L 59.45,66.03 L 57.00,66.96 L 54.41,67.53 L 51.73,67.70 L 49.01,67.47 L 46.32,66.84 L 43.73,65.81 L 41.29,64.40 L 39.06,62.63 L 37.10,60.55 L 35.46,58.19 L 34.18,55.61 L 33.30,52.85 L 32.85,49.98 L 32.84,47.06 L 33.29,44.14 L 34.18,41.30 L 35.51,38.58 L 37.24,36.07 L 39.34,33.80 L 41.77,31.83 L 44.47,30.22 L 47.39,28.99 L 50.46,28.18 L 53.62,27.80 L 56.81,27.88 L 59.95,28.40 L 62.97,29.36 L 65.81,30.74 L 68.39,32.51 L 70.66,34.62 L 72.56,37.04 L 74.05,39.70 L 75.08,42.54 L 75.64,45.51 L 75.69,48.53 L 75.24,51.54 L 74.29,54.47 L 72.85,57.25 L 70.96,59.82 L 68.67,62.12 L 66.01,64.09"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 65.5,45.5 L 65.5,27.5 L 79.5,24.5 L 79.5,42.5"
          fill="none"
          stroke="#0D0F12"
          strokeWidth="6.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 65.5,45.5 L 65.5,27.5 L 79.5,24.5 L 79.5,42.5"
          fill="none"
          stroke="#60A5FA"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 64.5,27.5 L 80.5,24.5"
          fill="none"
          stroke="#60A5FA"
          strokeWidth="5.2"
          strokeLinecap="butt"
        />
        <ellipse
          cx="62.0"
          cy="46.2"
          rx="4.6"
          ry="3.4"
          transform="rotate(-22 62.0 46.2)"
          fill="#60A5FA"
          stroke="#0D0F12"
          strokeWidth="1.2"
        />
        <ellipse
          cx="76.0"
          cy="43.2"
          rx="4.6"
          ry="3.4"
          transform="rotate(-22 76.0 43.2)"
          fill="#60A5FA"
          stroke="#0D0F12"
          strokeWidth="1.2"
        />

        <path
          d="M 34.5,77.5 L 34.5,58.5 Q 39.5,60.2 42.5,65.5"
          fill="none"
          stroke="#0D0F12"
          strokeWidth="6.0"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 34.5,77.5 L 34.5,58.5 Q 39.5,60.2 42.5,65.5"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <ellipse
          cx="31.2"
          cy="78.0"
          rx="4.5"
          ry="3.3"
          transform="rotate(-22 31.2 78.0)"
          fill="#FFFFFF"
          stroke="#0D0F12"
          strokeWidth="1.2"
        />
      </g>
    </svg>
  );
}
