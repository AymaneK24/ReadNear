import { ICONS, type IconName } from "@/lib/icons";

/** Same output as the prototype's icon(name, size, strokeWidth). */
export function Icon({ name, size = 24, w = 1.9 }: { name: IconName; size?: number; w?: number }) {
  return (
    <svg className="i" width={size} height={size} viewBox="0 0 24 24" strokeWidth={w} aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}
