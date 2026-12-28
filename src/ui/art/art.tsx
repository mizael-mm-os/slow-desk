type Drawing = "dripper" | "filters" | "mug" | "notebook" | "pen" | "refills" | "lamp" | "timer" | "tray" | "notice" | "plug" | "set" | "bank";

export function Art({ name, option = null }: { name: Drawing; option?: string | null }) {
  return (
    <svg className={option ? `look-${option}` : undefined} viewBox={name === "set" ? "0 0 624 470" : "0 0 400 400"} aria-hidden="true">
      <use href={`#p-${name}`} />
    </svg>
  );
}
