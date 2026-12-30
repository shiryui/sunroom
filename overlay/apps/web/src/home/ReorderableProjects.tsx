import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ReactNode } from "react";

import { updateClientSettings } from "../hooks/useSettings";
import { cn } from "../lib/utils";
import type { SidebarProjectSnapshot } from "../sidebarProjectGrouping";
import { useUiStateStore } from "../uiStateStore";

const MOUSE_ACTIVATION = { activationConstraint: { distance: 6 } };
const TOUCH_ACTIVATION = { activationConstraint: { delay: 250, tolerance: 8 } };
const DRAG_MODIFIERS = [restrictToVerticalAxis, restrictToParentElement];

function moveProject(
  projects: ReadonlyArray<SidebarProjectSnapshot>,
  { active, over }: DragEndEvent,
) {
  if (!over || active.id === over.id) return;
  const indexOf = (key: string | number) =>
    projects.findIndex((project) => project.projectKey === key);
  useUiStateStore.getState().reorderProjects(projects, indexOf(active.id), indexOf(over.id));
  void updateClientSettings({ sidebarProjectSortOrder: "manual" });
}

function ReorderableProject({ projectKey, children }: { projectKey: string; children: ReactNode }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: projectKey,
  });
  return (
    <li
      {...listeners}
      ref={setNodeRef}
      className={cn("rounded-md", isDragging && "relative z-10 bg-sidebar-row-active shadow-md")}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {children}
    </li>
  );
}

export function ReorderableProjects({
  projects,
  listedProjects,
  children,
}: {
  projects: ReadonlyArray<SidebarProjectSnapshot>;
  listedProjects: ReadonlyArray<SidebarProjectSnapshot>;
  children: (project: SidebarProjectSnapshot) => ReactNode;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, MOUSE_ACTIVATION),
    useSensor(TouchSensor, TOUCH_ACTIVATION),
  );
  const pinned = listedProjects.filter((project) => project.pinned);
  const others = listedProjects.filter((project) => !project.pinned);
  return [
    { id: "pinned", block: pinned },
    { id: "others", block: others },
  ].map(({ id, block }) =>
    block.length === 0 ? null : (
      <DndContext
        key={id}
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={DRAG_MODIFIERS}
        onDragEnd={(event) => moveProject(projects, event)}
      >
        <SortableContext
          items={block.map((project) => project.projectKey)}
          strategy={verticalListSortingStrategy}
        >
          <ul>
            {block.map((project) => (
              <ReorderableProject key={project.projectKey} projectKey={project.projectKey}>
                {children(project)}
              </ReorderableProject>
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    ),
  );
}
