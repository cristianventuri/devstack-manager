import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";

const KEY_STEP = 16;

/**
 * Barra de redimensionar na borda de um painel (`edge` = lado da barra; o painel precisa ser `relative`).
 * Arrastar com o mouse, setas do teclado e duplo clique volta ao tamanho padrão.
 */
export function Resizer({
  edge,
  width,
  min,
  max,
  defaultWidth,
  label,
  onResize,
}: {
  edge: "left" | "right";
  width: number;
  min: number;
  max: number;
  defaultWidth: number;
  label: string;
  onResize: (width: number) => void;
}) {
  const { t } = useTranslation();
  const drag = useRef<{ x: number; width: number } | null>(null);
  const clamp = (value: number) => Math.round(Math.min(max, Math.max(min, value)));
  // Barra à direita: arrastar para a direita alarga. Barra à esquerda: o contrário.
  const direction = edge === "right" ? 1 : -1;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    drag.current = { x: e.clientX, width };
    e.currentTarget.setPointerCapture(e.pointerId);
    document.body.classList.add("is-resizing-col");
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) onResize(clamp(drag.current.width + (e.clientX - drag.current.x) * direction));
  };

  const stop = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    document.body.classList.remove("is-resizing-col");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: KEY_STEP, ArrowLeft: -KEY_STEP }[e.key];
    if (step) onResize(clamp(width + step * direction));
    else return;
    e.preventDefault();
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title={`${label} (${t("common.doubleClickReset")})`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onDoubleClick={() => onResize(clamp(defaultWidth))}
      onKeyDown={onKeyDown}
      className={`group absolute top-0 bottom-0 z-30 flex w-2 cursor-col-resize justify-center outline-none ${edge === "right" ? "-right-1" : "-left-1"}`}
    >
      <span className="h-full w-px bg-transparent transition group-hover:w-0.5 group-hover:bg-brand-500/60 group-focus-visible:w-0.5 group-focus-visible:bg-brand-500" />
    </div>
  );
}
