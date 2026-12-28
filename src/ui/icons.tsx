const Icon = ({ path, className }: { path: string; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path d={path} />
  </svg>
);

const Small = ({ path }: { path: string }) => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d={path} />
  </svg>
);

export const BagIcon = () => <Icon path="M5 8h14l1 13H4zM8.5 8V6.5a3.5 3.5 0 0 1 7 0V8" />;
export const MoonIcon = () => <Icon className="moon" path="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />;
export const SunIcon = () => (
  <svg className="sun" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="4.5" />
    <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
  </svg>
);
export const CloseIcon = () => <Icon path="M5 5l14 14M19 5L5 19" />;
export const ReceiptIcon = () => <Icon path="M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8h5M9.5 12h3" />;
export const UpIcon = () => <Icon path="M6 15l6-6 6 6" />;
export const LessIcon = () => <Small path="M4 10h12" />;
export const MoreIcon = () => <Small path="M4 10h12M10 4v12" />;
