import { useRef, useState, type PointerEvent } from 'react';

interface TouchJoystickProps {
  disabled?: boolean;
  onVectorChange: (dx: number, dy: number) => void;
}

const MAX_RADIUS = 26;

export function TouchJoystick({ disabled = false, onVectorChange }: TouchJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  function resetJoystick() {
    activePointerId.current = null;
    setIsDragging(false);
    setKnobOffset({ x: 0, y: 0 });
    onVectorChange(0, 0);
  }

  function updateFromPointer(clientX: number, clientY: number) {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rawDx = clientX - cx;
    const rawDy = clientY - cy;
    const dist = Math.hypot(rawDx, rawDy);
    const clamped = Math.min(dist, MAX_RADIUS);
    const angle = Math.atan2(rawDy, rawDx);

    const ox = dist > 0 ? Math.cos(angle) * clamped : 0;
    const oy = dist > 0 ? Math.sin(angle) * clamped : 0;
    setKnobOffset({ x: ox, y: oy });

    if (dist < 5) {
      onVectorChange(0, 0);
    } else {
      onVectorChange(ox / MAX_RADIUS, oy / MAX_RADIUS);
    }
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (disabled || activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (disabled || activePointerId.current !== e.pointerId) return;
    updateFromPointer(e.clientX, e.clientY);
  }

  function handlePointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (activePointerId.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetJoystick();
  }

  return (
    <div
      ref={baseRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={resetJoystick}
      aria-label="Movement joystick"
      className={`touch-game-surface relative h-20 w-20 rounded-full border border-[#FCECD2]/45 bg-[#2B1D14]/30 backdrop-blur-[1px] flex items-center justify-center transition-opacity ${
        disabled
          ? 'opacity-20 pointer-events-none'
          : isDragging
            ? 'opacity-75'
            : 'opacity-35'
      }`}
    >
      <div className="h-9 w-9 rounded-full border border-white/20 pointer-events-none" />
      <div
        style={{
          transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
        }}
        className="absolute h-8 w-8 rounded-full bg-[#D96B27] border border-[#FFFDF9]/85 shadow-sm pointer-events-none transition-transform duration-75"
      />
    </div>
  );
}
