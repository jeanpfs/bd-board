import { useMemo, useRef, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { ChevronDown, ChevronRight, Layers } from 'lucide-react'

import { BeadCard } from '@/components/bead-card'
import { SubtaskProgress } from '@/components/subtask-progress'
import { StatusColumnHeader } from '@/components/status-column-header'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { isEpic, mapStatus } from '@/lib/types'
import { pointerFirst } from '@/lib/board-dnd'
import {
  PRIORITIES,
  PRIORITY_TEXT_CLASS,
  PRIORITY_WORD,
  beadMatches,
  compareBeads,
} from '@/lib/sort'

import type { ReactNode } from 'react'
import type { DragEndEvent, DragOverEvent, DragStartEvent } from '@dnd-kit/core'
import type { SortKey } from '@/lib/sort'
import type { Bead, BeadColumn } from '@/lib/types'

export type SwimlaneGroup = 'epic' | 'priority'

interface BoardSwimlanesProps {
  beads: Bead[]
  search: string
  priorities: number[]
  ready: boolean
  assignee: string
  due: 'week' | 'overdue' | undefined
  snoozed: boolean
  sort: SortKey
  groupBy: SwimlaneGroup
  nested?: boolean
  onOpen: (bead: Bead) => void
  applyDrop: (activeId: string, toColumn: BeadColumn) => void
}

const PRIORITY_HINT: Record<number, string> = {
  0: 'highest',
  4: 'lowest',
}

const COLUMN_KEYS: BeadColumn[] = ['open', 'in_progress', 'blocked', 'closed']

const COLUMN_LABEL: Record<BeadColumn, string> = {
  open: 'Open',
  in_progress: 'In progress',
  blocked: 'Blocked',
  closed: 'Closed',
}

function emptyByColumn(): Record<BeadColumn, Bead[]> {
  return { open: [], in_progress: [], blocked: [], closed: [] }
}

function groupByColumn(
  beads: Bead[],
  compare: (a: Bead, b: Bead) => number,
): Record<BeadColumn, Bead[]> {
  const grouped = emptyByColumn()
  for (const b of beads) grouped[mapStatus(b).column].push(b)
  for (const key of COLUMN_KEYS) grouped[key].sort(compare)
  return grouped
}

function LaneCell({
  column,
  beads,
  onOpen,
  nested,
  highlighted,
}: {
  column: BeadColumn
  beads: Bead[]
  onOpen: (bead: Bead) => void
  nested: boolean
  /** The card being dragged would land here (the pointer may be over one of its cards). */
  highlighted: boolean
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column })
  const ids = useMemo(() => beads.map((b) => b.id), [beads])

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex min-h-19 w-full shrink-0 snap-start flex-col gap-2 rounded-[10px] bg-canvas p-2 ring-1 ring-inset ring-white/5 transition-colors md:w-auto md:min-w-0 md:shrink',
        (isOver || highlighted) && 'bg-primary/5 ring-primary/30',
      )}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {beads.map((bead) => (
          <BeadCard key={bead.id} bead={bead} onOpen={onOpen} nested={nested} />
        ))}
      </SortableContext>
      {beads.length === 0 ? (
        <span className="flex flex-1 items-center justify-center py-3 font-mono text-badge text-white/22">
          —
        </span>
      ) : null}
    </div>
  )
}

/**
 * Below md a lane's columns are one sideways-scrolling row. An element inside
 * that scroller cannot stick to the board's vertical scroller, so the status
 * headers live in their own row above it (sticky under the lane header, which
 * is h-9) and follow the row's scrollLeft. From md the row is a plain grid.
 */
function SwipeRow({
  byColumn,
  children,
}: {
  byColumn: Record<BeadColumn, Bead[]>
  children: ReactNode
}) {
  const headersRef = useRef<HTMLDivElement>(null)
  return (
    <>
      <div
        ref={headersRef}
        className="sticky top-9 z-[9] flex gap-3 overflow-hidden bg-background md:hidden"
      >
        {COLUMN_KEYS.map((key) => (
          <StatusColumnHeader
            key={key}
            column={key}
            label={COLUMN_LABEL[key]}
            count={byColumn[key].length}
            className="w-full shrink-0"
          />
        ))}
      </div>
      <div
        onScroll={(e) => {
          if (headersRef.current)
            headersRef.current.scrollLeft = e.currentTarget.scrollLeft
        }}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto md:grid md:grid-cols-2 md:overflow-visible xl:grid-cols-4"
      >
        {children}
      </div>
    </>
  )
}

function SwimLane({
  epic,
  title,
  childBeads,
  sort,
  nested,
  onOpen,
  applyDrop,
  defaultOpen = true,
}: {
  epic?: Bead
  title?: ReactNode
  childBeads: Bead[]
  sort: SortKey
  nested: boolean
  onOpen: (bead: Bead) => void
  applyDrop: (activeId: string, toColumn: BeadColumn) => void
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [activeBead, setActiveBead] = useState<Bead | null>(null)
  const [overColumn, setOverColumn] = useState<BeadColumn | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const byColumn = useMemo(
    () => groupByColumn(childBeads, compareBeads(sort)),
    [childBeads, sort],
  )
  const beadsById = useMemo(() => {
    const map = new Map<string, Bead>()
    for (const b of childBeads) map.set(b.id, b)
    return map
  }, [childBeads])
  const done = byColumn.closed.length

  function columnOfId(id: string): BeadColumn | null {
    if ((COLUMN_KEYS as string[]).includes(id)) return id as BeadColumn
    const bead = beadsById.get(id)
    return bead ? mapStatus(bead).column : null
  }

  function onDragStart(event: DragStartEvent) {
    const dragged = event.active.data.current?.bead as Bead | undefined
    setActiveBead(dragged ?? beadsById.get(String(event.active.id)) ?? null)
  }

  function onDragOver(event: DragOverEvent) {
    setOverColumn(event.over ? columnOfId(String(event.over.id)) : null)
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveBead(null)
    setOverColumn(null)
    const { active, over } = event
    if (!over) return
    const to = columnOfId(String(over.id))
    if (to) applyDrop(String(active.id), to)
  }

  return (
    <section className="flex flex-col gap-2">
      <header className="sticky top-0 z-10 flex h-9 items-center gap-2 rounded-[8px] bg-canvas pr-2.5 pl-1.5 ring-1 ring-inset ring-border md:static">
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'Collapse lane' : 'Expand lane'}
        >
          {open ? (
            <ChevronDown className="size-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-4" aria-hidden="true" />
          )}
        </Button>

        {epic ? (
          <Button
            variant="link"
            onClick={() => onOpen(epic)}
            className="h-auto min-w-0 shrink gap-2 p-0"
          >
            <Layers
              className="size-3.5 shrink-0 text-primary-text"
              aria-hidden="true"
            />
            <span className="font-mono text-badge text-muted-foreground">
              {epic.id}
            </span>
            <span className="truncate text-body font-medium tracking-[-0.005em] text-foreground">
              {epic.title}
            </span>
          </Button>
        ) : (
          <span className="flex items-center gap-2 text-body font-medium text-muted-foreground">
            {title}
          </span>
        )}

        <span className="ml-auto flex shrink-0 items-center gap-3">
          {epic ? (
            <span className="hidden w-30 sm:block">
              <SubtaskProgress childBeads={childBeads} showDots={false} />
            </span>
          ) : null}
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {done}/{childBeads.length}
          </span>
        </span>
      </header>

      {open ? (
        <DndContext
          sensors={sensors}
          collisionDetection={pointerFirst}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={() => {
            setActiveBead(null)
            setOverColumn(null)
          }}
        >
          <SwipeRow byColumn={byColumn}>
            {COLUMN_KEYS.map((key) => (
              <LaneCell
                key={key}
                column={key}
                beads={byColumn[key]}
                onOpen={onOpen}
                nested={nested}
                highlighted={
                  overColumn === key &&
                  activeBead !== null &&
                  mapStatus(activeBead).column !== key
                }
              />
            ))}
          </SwipeRow>
          {/* No drop animation: the card is already in its new column (optimistic), so flying the
              overlay back to where the card was picked up only looked like the move failed. */}
          <DragOverlay dropAnimation={null}>
            {activeBead ? (
              <BeadCard bead={activeBead} onOpen={() => {}} overlay />
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : null}
    </section>
  )
}

interface Lane {
  key: string
  epic?: Bead
  title?: ReactNode
  children: Bead[]
}

export function BoardSwimlanes({
  beads,
  search,
  priorities,
  ready,
  assignee,
  due,
  snoozed,
  sort,
  groupBy,
  nested = false,
  onOpen,
  applyDrop,
}: BoardSwimlanesProps) {
  const { lanes, totals, hasAny } = useMemo(() => {
    const matches = (b: Bead) =>
      beadMatches(b, search, priorities, ready, assignee, due, snoozed)
    const epicIds = new Set(beads.filter(isEpic).map((e) => e.id))
    // In nested mode, children of a non-epic parent are pulled out of the
    // lane grid and shown inline inside their parent's card instead — but an
    // epic's direct children keep grouping into the epic's lane as usual,
    // since epics are lane headers here, not cards, and have nowhere to nest into.
    const isNestedAway = (b: Bead) =>
      nested && !!b.parent && !epicIds.has(b.parent)
    const work = beads.filter(
      (b) => !isEpic(b) && matches(b) && !isNestedAway(b),
    )

    let builtLanes: Lane[]
    if (groupBy === 'priority') {
      builtLanes = PRIORITIES.map((p) => ({
        key: `p${p}`,
        title: (
          <>
            <span
              className={cn(
                'rounded-[4px] px-1.5 py-px font-mono text-badge font-semibold ring-1 ring-inset ring-current',
                PRIORITY_TEXT_CLASS[p],
              )}
            >
              P{p}
            </span>
            <span className="text-foreground">{PRIORITY_WORD[p]}</span>
            {PRIORITY_HINT[p] ? (
              <span className="text-xs text-faint">· {PRIORITY_HINT[p]}</span>
            ) : null}
          </>
        ),
        children: work.filter((b) => b.priority === p),
      })).filter((lane) => lane.children.length > 0)
    } else {
      const epics = beads.filter(isEpic)

      const childrenByEpic = new Map<string, Bead[]>()
      for (const b of work) {
        if (b.parent && epicIds.has(b.parent)) {
          const list = childrenByEpic.get(b.parent) ?? []
          list.push(b)
          childrenByEpic.set(b.parent, list)
        }
      }

      const epicOrder = [...epics].sort(compareBeads('priority'))
      const epicLanes = epicOrder
        .map((epic) => ({
          key: epic.id,
          epic,
          children: childrenByEpic.get(epic.id) ?? [],
        }))
        .filter((lane) => lane.children.length > 0)

      const orphans = work.filter((b) => !b.parent || !epicIds.has(b.parent))

      builtLanes =
        orphans.length > 0
          ? [
              { key: 'no-epic', title: 'No epic', children: orphans },
              ...epicLanes,
            ]
          : epicLanes
    }

    const totalByColumn = emptyByColumn()
    for (const b of work) totalByColumn[mapStatus(b).column].push(b)

    return {
      lanes: builtLanes,
      totals: totalByColumn,
      hasAny: builtLanes.length > 0,
    }
  }, [
    beads,
    search,
    priorities,
    ready,
    assignee,
    due,
    snoozed,
    groupBy,
    nested,
  ])

  if (!hasAny) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <span className="text-sm text-muted-foreground/60">
          No beads match the filters
        </span>
      </div>
    )
  }

  // The column titles sit outside the scrolling area, so nothing that scrolls
  // can paint over or above them (a sticky header leaked cards in WKWebView).
  // Both grids reserve the same scrollbar gutter to keep the columns aligned.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="hidden grid-cols-1 gap-3 overflow-hidden pt-3 pb-2.5 [scrollbar-gutter:stable] md:grid md:grid-cols-2 xl:grid-cols-4">
        {COLUMN_KEYS.map((key) => (
          <StatusColumnHeader
            key={key}
            column={key}
            label={COLUMN_LABEL[key]}
            count={totals[key].length}
          />
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-2 [scrollbar-gutter:stable]">
        <div className="flex flex-col gap-3.5">
          {lanes.map((lane) => (
            <SwimLane
              key={lane.key}
              epic={lane.epic}
              title={lane.title}
              childBeads={lane.children}
              sort={sort}
              nested={nested}
              onOpen={onOpen}
              applyDrop={applyDrop}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
