// Icons for the site navigation: plain strokes in the text colour, hidden from screen readers
// since each sits beside its section's name.
import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const HomeIcon = () => (
  <Icon>
    <path d="M3 11l9-8 9 8" />
    <path d="M5 10v10h14V10" />
  </Icon>
);

export const CatalogueIcon = () => (
  <Icon>
    <path d="M4 5h16M4 12h16M4 19h10" />
  </Icon>
);

export const ItemsIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="4" />
  </Icon>
);

export const LocationsIcon = () => (
  <Icon>
    <path d="M3 7l9-4 9 4-9 4z" />
    <path d="M3 12l9 4 9-4M3 17l9 4 9-4" />
  </Icon>
);

export const GoalsIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1" />
  </Icon>
);

export const HistoryIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Icon>
);
