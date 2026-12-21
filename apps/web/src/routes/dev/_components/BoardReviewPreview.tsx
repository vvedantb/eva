import { useState, type ReactNode } from "react";
import type { Id } from "@eva/backend";
import {
  KanbanCard,
  KanbanProvider,
  Tabs,
  TabsList,
  TabsTrigger,
  type KanbanColumnDef,
  type KanbanItem,
} from "@vvedantb/ui";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { PageTitleProvider } from "@/lib/contexts/PageTitleContext";
import {
  KanbanColumn,
  KANBAN_COLUMN_WIDTH_CLASS,
} from "@/lib/components/kanban/KanbanColumn";
import { QuickTaskCard } from "@/lib/components/quick-tasks/QuickTaskCard";
import { QuickTaskDraftRow } from "@/lib/components/quick-tasks/QuickTaskDraftRow";
import {
  statusConfig,
  type TaskStatus,
} from "@/lib/components/tasks/TaskStatusBadge";

type Viewer = "meeting" | "sam";
type Column = "todo" | "in_progress" | "in_review" | "done";
type Role = "business" | "designer" | "dev";
type Person = {
  _id: Id<"users">;
  firstName: string;
  lastName: undefined;
  fullName: undefined;
  role: Role;
};

const person = (id: string, firstName: string, role: Role): Person => ({
  _id: id as Id<"users">,
  firstName,
  lastName: undefined,
  fullName: undefined,
  role,
});
const ALEX = person("u-alex", "Alex", "business");
const MIA = person("u-mia", "Mia", "business");
const JO = person("u-jo", "Jo", "business");
const PRIYA = person("u-priya", "Priya", "dev");
const SAM = person("u-sam", "Sam", "designer");

const DAY = 86_400_000;
const NOW = Date.now();

type DemoCard = {
  id: string;
  numId: number;
  title: string;
  by: Person;
  ageDays: number;
  status: TaskStatus;
  priority?: "urgent" | "high";
  tags?: string[];
  evaAsked?: boolean;
  scheduledAt?: number;
};

type ReviewGroup = { waitingOn: Person; askedDays: number[]; cards: DemoCard[] };

const DRAFTS = [
  { id: "d1", title: "Gift card balance page", description: "Show the balance and expiry on the account page." },
];

const TODO: DemoCard[] = [
  { id: "t1", numId: 412, title: "Promo banner copy for January", by: MIA, ageDays: 1, status: "todo", scheduledAt: NOW + 12 * DAY },
  { id: "t2", numId: 409, title: "Checkout trust badges", by: ALEX, ageDays: 3, status: "todo", tags: ["checkout"] },
];

const IN_PROGRESS: DemoCard[] = [
  { id: "p1", numId: 405, title: "Store locator map", by: ALEX, ageDays: 2, status: "in_progress", evaAsked: true },
  { id: "p2", numId: 403, title: "Order history filters", by: MIA, ageDays: 2, status: "in_progress" },
  { id: "p3", numId: 398, title: "Newsletter sign-up modal", by: MIA, ageDays: 4, status: "in_progress" },
  { id: "p4", numId: 391, title: "Returns form validation", by: JO, ageDays: 5, status: "in_progress", priority: "high" },
];

const REVIEW: ReviewGroup[] = [
  {
    waitingOn: PRIYA,
    askedDays: [6, 4, 2, 1],
    cards: [
      { id: "r1", numId: 371, title: "Fix VAT rounding on invoices", by: JO, ageDays: 9, status: "code_review", priority: "urgent" },
      { id: "r2", numId: 377, title: "Basket upsell carousel", by: ALEX, ageDays: 7, status: "code_review" },
      { id: "r3", numId: 380, title: "Wishlist share link", by: MIA, ageDays: 6, status: "code_review" },
      { id: "r4", numId: 384, title: "Size guide drawer", by: ALEX, ageDays: 4, status: "code_review" },
    ],
  },
  {
    waitingOn: SAM,
    askedDays: [2, 1],
    cards: [
      { id: "r5", numId: 386, title: "Product page hero layout", by: MIA, ageDays: 4, status: "code_review" },
      { id: "r6", numId: 388, title: "Mobile nav spacing", by: JO, ageDays: 3, status: "code_review" },
    ],
  },
  {
    waitingOn: ALEX,
    askedDays: [1],
    cards: [
      { id: "r7", numId: 395, title: "Delivery cut-off message", by: MIA, ageDays: 2, status: "code_review" },
    ],
  },
];

const DONE: DemoCard[] = [
  { id: "x1", numId: 366, title: "Account deletion flow", by: JO, ageDays: 12, status: "done" },
  { id: "x2", numId: 369, title: "Footer links update", by: ALEX, ageDays: 10, status: "done" },
  { id: "x3", numId: 352, title: "Old loyalty widget", by: MIA, ageDays: 20, status: "cancelled" },
];

const COLUMN_CONFIG: Record<Column, (typeof statusConfig)[TaskStatus]> = {
  todo: statusConfig.todo,
  in_progress: statusConfig.in_progress,
  in_review: { ...statusConfig.code_review, label: "In Review" },
  done: { ...statusConfig.done, label: "Done" },
};

const COLUMNS: KanbanColumnDef[] = (Object.keys(COLUMN_CONFIG) as Column[]).map(
  (id) => ({ id, name: COLUMN_CONFIG[id].label }),
);

const ALL_CARDS = [...TODO, ...IN_PROGRESS, ...REVIEW.flatMap((g) => g.cards), ...DONE];
const KANBAN_DATA: KanbanItem[] = ALL_CARDS.map((card) => ({
  id: card.id,
  name: card.title,
  column: card.status,
}));

/** Dev mockup of the proposed To do | In progress | In review | Done Board. */
export function BoardReviewPreview() {
  const [viewer, setViewer] = useState<Viewer>("meeting");
  const me = viewer === "sam" ? SAM : undefined;
  const groups = me
    ? [...REVIEW].sort((a, b) => Number(b.waitingOn === me) - Number(a.waitingOn === me))
    : REVIEW;
  const reviewCount = REVIEW.reduce((n, g) => n + g.cards.length, 0);

  return (
    <PageTitleProvider>
    <div className="flex h-dvh min-h-0 flex-col bg-background text-foreground">
      <PageWrapper
        title="Board"
        fillHeight
        layout="flush"
        headerRight={
          <Tabs value={viewer} onValueChange={(v) => setViewer(v === "sam" ? "sam" : "meeting")}>
            <TabsList size="sm" variant="segmented" aria-label="Viewing as">
              <TabsTrigger value="meeting">Weekly meeting</TabsTrigger>
              <TabsTrigger value="sam">Sam (designer)</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      >
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-3 pt-0">
          <KanbanProvider columns={COLUMNS} data={KANBAN_DATA}>
            <div className="flex h-full min-h-0 w-full min-w-0 flex-1 items-stretch gap-2 overflow-x-auto pb-1 sm:gap-3">
              <BoardColumn id="todo" count={TODO.length + DRAFTS.length}>
                {DRAFTS.map((draft) => (
                  <div key={draft.id} className="pb-1.5">
                    <QuickTaskDraftRow
                      id={draft.id as Id<"sessions">}
                      repoId={undefined}
                      title={draft.title}
                      description={draft.description}
                    />
                  </div>
                ))}
                {TODO.map((card) => (
                  <DemoTaskCard key={card.id} card={card} />
                ))}
              </BoardColumn>
              <BoardColumn id="in_progress" count={IN_PROGRESS.length}>
                {IN_PROGRESS.map((card) => (
                  <DemoTaskCard key={card.id} card={card} />
                ))}
              </BoardColumn>
              <BoardColumn id="in_review" count={reviewCount}>
                {groups.map((group) => (
                  <div key={group.waitingOn._id}>
                    <p className="flex items-baseline justify-between gap-2 px-1 py-1.5 text-xs font-medium text-muted-foreground">
                      <span>
                        {group.waitingOn === me ? "Waiting on you" : `Waiting on ${group.waitingOn.firstName}`}
                        <span className="ml-1.5 tabular-nums text-foreground/50">
                          {group.cards.length}
                        </span>
                      </span>
                      <span className="text-2xs tabular-nums text-muted-foreground/70">
                        oldest {Math.max(...group.askedDays)}d
                      </span>
                    </p>
                    {group.cards.map((card) => (
                      <DemoTaskCard
                        key={card.id}
                        card={card}
                        needsYou={group.waitingOn === me}
                      />
                    ))}
                  </div>
                ))}
              </BoardColumn>
              <BoardColumn id="done" count={DONE.length}>
                {DONE.map((card) => (
                  <DemoTaskCard key={card.id} card={card} />
                ))}
              </BoardColumn>
            </div>
          </KanbanProvider>
        </div>
      </PageWrapper>
    </div>
    </PageTitleProvider>
  );
}

function BoardColumn({
  id,
  count,
  children,
}: {
  id: Column;
  count: number;
  children: ReactNode;
}) {
  return (
    <div className={`flex min-h-0 self-stretch ${KANBAN_COLUMN_WIDTH_CLASS}`}>
      <KanbanColumn id={id} config={COLUMN_CONFIG[id]} count={count} droppable={false}>
        {children}
      </KanbanColumn>
    </div>
  );
}

function DemoTaskCard({ card, needsYou = false }: { card: DemoCard; needsYou?: boolean }) {
  return (
    <div className="pb-1.5">
      <KanbanCard id={card.id}>
        <QuickTaskCard
          id={card.id as Id<"sessions">}
          numId={card.numId}
          title={card.title}
          status={card.status}
          priority={card.priority}
          tags={card.tags}
          scheduledAt={card.scheduledAt}
          createdByUser={card.by}
          createdAt={NOW - card.ageDays * DAY}
          isAwaitingAnswer={card.evaAsked === true || needsYou}
          awaitingHint={needsYou ? `${card.by.firstName} asked you to review` : undefined}
        />
      </KanbanCard>
    </div>
  );
}
