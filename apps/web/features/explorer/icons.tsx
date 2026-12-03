import type { CSSProperties } from "react";
const shapes = {
  folder: (
    <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  ),
  file: (
    <>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v5h4M9 12h6M9 15h4" />
    </>
  ),
  repo: (
    <>
      <path d="M5 5a2 2 0 0 1 2-2h12v17H7a2 2 0 0 1 0-4h12M5 5v13" />
      <path d="M9 6h5" />
    </>
  ),
  branch: (
    <>
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="6" r="2" />
      <path d="M6 7v10m0-2c7 0 12-2 12-7" />
    </>
  ),
  commit: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M2 12h6m8 0h6" />
    </>
  ),
  map: (
    <>
      <rect x="9" y="2" width="6" height="5" rx="1" />
      <rect x="2" y="17" width="6" height="5" rx="1" />
      <rect x="16" y="17" width="6" height="5" rx="1" />
      <path d="M12 7v5H5v5m7-5h7v5" />
    </>
  ),
  list: (
    <>
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="m15 15 5 5" />
    </>
  ),
  link: (
    <>
      <path d="m10 14 4-4m-6 2-2 2a4 4 0 0 0 6 6l3-3m1-5 2-2a4 4 0 0 0-6-6l-3 3" />
    </>
  ),
  external: (
    <>
      <path d="M13 4h7v7m0-7L10 14m0-9H5v14h14v-5" />
    </>
  ),
  chevron: <path d="m9 5 7 7-7 7" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  code: (
    <>
      <path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 16" />
    </>
  ),
  crosshair: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 10 5-10 5L2 8zm-9 10 9 5 9-5m-18 5 9 5 9-5" />
    </>
  ),
  github: (
    <path d="M9 20c-4 1-4-2-6-2m12 4v-4a3 3 0 0 0-.8-2.2c2.8-.3 5.8-1.4 5.8-6.2a4.8 4.8 0 0 0-1.3-3.4c.1-1 .1-2-.3-3.1 0 0-1.1-.3-3.5 1.3a12.2 12.2 0 0 0-6.4 0C6.1 2.8 5 3.1 5 3.1c-.4 1.1-.4 2.1-.2 3.1a4.8 4.8 0 0 0-1.3 3.4c0 4.8 3 5.9 5.8 6.2A3 3 0 0 0 8.5 18v4" />
  ),
} as const;
export type IconName = keyof typeof shapes;
export function Icon({
  name,
  size = 18,
  style,
}: {
  name: IconName;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      style={style}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shapes[name]}
    </svg>
  );
}
