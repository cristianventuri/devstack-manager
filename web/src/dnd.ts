import { closestCenter, pointerWithin, type CollisionDetection, type DraggableSyntheticListeners, type DragEndEvent, type Modifier } from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { getEventCoordinates } from "@dnd-kit/utilities";
import type { KeyboardEvent } from "react";
import { actions } from "./actions";
import type { Container, NewStackItem } from "./api/types";
import { getState, openDialog } from "./store";

export type DragData =
  | { kind: "project"; name: string }
  | { kind: "container"; container: Container }
  | { kind: "stack"; stackId: string; name: string; color: string }
  | { kind: "stack-item"; stackId: string; itemId: string; label: string };

export type DropData = { kind: "stack"; stackId: string } | { kind: "new-stack" } | { kind: "stack-item"; stackId: string; itemId: string };

const dropKind = (data: unknown) => (data as DropData | undefined)?.kind;

/** Cards de projeto/container: podem cair numa stack ou na área "nova stack". */
export const isCardDrag = (data: DragData | null | undefined) => data?.kind === "project" || data?.kind === "container";

/**
 * Stacks reordenam entre si e itens de stack só dentro da própria stack; cards (projeto/container)
 * só caem numa stack ou na área "nova stack", e pelo ponteiro (sem soltar "por perto").
 */
export const collisionDetection: CollisionDetection = (args) => {
  const active = args.active.data.current as DragData | undefined;
  if (active?.kind === "stack") {
    const stacks = args.droppableContainers.filter((c) => dropKind(c.data.current) === "stack");
    return closestCenter({ ...args, droppableContainers: stacks });
  }
  if (active?.kind === "stack-item") {
    const siblings = args.droppableContainers.filter((c) => {
      const data = c.data.current as DropData | undefined;
      return data?.kind === "stack-item" && data.stackId === active.stackId;
    });
    return closestCenter({ ...args, droppableContainers: siblings });
  }
  const targets = args.droppableContainers.filter((c) => ["stack", "new-stack"].includes(dropKind(c.data.current) ?? ""));
  return pointerWithin({ ...args, droppableContainers: targets });
};

/** O preview do arrasto é bem menor que o card: prende o canto dele logo abaixo do cursor. */
export const followCursor: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
  const start = activatorEvent && getEventCoordinates(activatorEvent);
  if (!start || !draggingNodeRect) return transform;
  return { ...transform, x: transform.x + start.x - draggingNodeRect.left + 12, y: transform.y + start.y - draggingNodeRect.top + 10 };
};

export function containerItem(container: Container): NewStackItem {
  return { type: "container", name: container.name, compose: container.compose, waitFor: null };
}

export function handleDragEnd({ active, over }: DragEndEvent) {
  const data = active.data.current as DragData | undefined;
  const target = over?.data.current as DropData | undefined;
  if (!data || !target) return;
  const { stacks } = getState();

  if (data.kind === "stack") {
    if (target.kind !== "stack" || target.stackId === data.stackId) return;
    const from = stacks.findIndex((s) => s.id === data.stackId);
    const to = stacks.findIndex((s) => s.id === target.stackId);
    if (from >= 0 && to >= 0) actions.reorderStacks(arrayMove(stacks, from, to));
    return;
  }

  if (data.kind === "stack-item") {
    if (target.kind !== "stack-item" || target.stackId !== data.stackId || target.itemId === data.itemId) return;
    const stack = stacks.find((s) => s.id === data.stackId);
    if (!stack) return;
    const from = stack.items.findIndex((i) => i.id === data.itemId);
    const to = stack.items.findIndex((i) => i.id === target.itemId);
    if (from >= 0 && to >= 0) actions.reorderItems(stack, arrayMove(stack.items, from, to));
    return;
  }

  if (target.kind === "new-stack") {
    openDialog({
      type: "stack-form",
      after: data.kind === "project" ? { kind: "project", project: data.name } : { kind: "item", item: containerItem(data.container) },
    });
    return;
  }
  if (target.kind !== "stack") return;
  const stack = stacks.find((s) => s.id === target.stackId);
  if (!stack) return;
  if (data.kind === "project") actions.dropProject(stack, data.name);
  else actions.addItem(stack, containerItem(data.container));
}

/**
 * O card inteiro é arrastável, mas Enter/Espaço nos botões internos não podem
 * iniciar o arrasto pelo teclado: só reage quando o foco está no próprio card.
 */
export function cardListeners(listeners: DraggableSyntheticListeners) {
  const { onKeyDown, ...rest } = (listeners ?? {}) as Record<string, (event: unknown) => void>;
  return {
    ...rest,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.target === event.currentTarget) onKeyDown?.(event);
    },
  };
}
