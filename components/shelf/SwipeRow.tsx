"use client";
import { useRef } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * The prototype's swipe actions: drag right past 90 px = "Read" (onRead),
 * drag left past 90 px = "Remove" (onRemove). A tap without a drag calls onTap.
 */
export function SwipeRow({
  onRead,
  onRemove,
  onTap,
  children,
}: {
  onRead?: () => void;
  onRemove?: () => void;
  onTap: () => void;
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLButtonElement>(null);
  const sw = useRef<{ x: number; y: number; dx: number; on: boolean } | null>(null);
  const swiped = useRef(false);

  const down = (e: React.PointerEvent) => {
    sw.current = { x: e.clientX, y: e.clientY, dx: 0, on: false };
  };
  const move = (e: React.PointerEvent) => {
    const s = sw.current;
    if (!s || !box.current || !row.current) return;
    let dx = e.clientX - s.x;
    if (!s.on) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.3) {
        s.on = true;
        box.current.classList.add("dragging");
        try {
          row.current.setPointerCapture(e.pointerId);
        } catch {}
      } else return;
    }
    if ((dx > 0 && !onRead) || (dx < 0 && !onRemove)) dx = dx / 6;
    s.dx = dx;
    box.current.dataset.dir = dx > 0 ? "l" : "r";
    row.current.style.transform = `translateX(${dx}px)`;
  };
  const end = () => {
    const s = sw.current;
    sw.current = null;
    if (!s || !box.current || !row.current) return;
    box.current.classList.remove("dragging");
    row.current.style.transform = "";
    if (!s.on) return;
    swiped.current = true;
    setTimeout(() => (swiped.current = false), 50);
    if (s.dx > 90 && onRead) onRead();
    else if (s.dx < -90 && onRemove) onRemove();
  };

  return (
    <div className="swipe" ref={box}>
      {onRead && (
        <div className="act l">
          <span>
            <Icon name="check" size={24} w={2.6} />
            Read
          </span>
        </div>
      )}
      {onRemove && (
        <div className="act r">
          <span>
            <Icon name="trash" size={22} w={2.2} />
            Remove
          </span>
        </div>
      )}
      <button
        className="row"
        ref={row}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onClick={() => !swiped.current && onTap()}
      >
        {children}
      </button>
    </div>
  );
}
