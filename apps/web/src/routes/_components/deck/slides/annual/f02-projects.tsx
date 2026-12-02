import type { ReactNode } from "react";
import {
  Accent,
  Card,
  Reveal,
  Shell,
  Title,
} from "../../_components/DeckPrimitives";
import { MaskedText } from "../../_components/motion";

const LABEL = "text-sm font-semibold tracking-[0.14em] text-white/45 uppercase";

interface Recap {
  title: ReactNode;
  built: readonly string[];
  changed: readonly string[];
  lesson?: ReactNode;
  labels?: readonly [string, string];
}

export function ProjectRecap({ recap }: { recap: Recap }) {
  const [builtLabel, changedLabel] = recap.labels ?? [
    "What I built",
    "What it changed",
  ];
  const columns = [
    { label: builtLabel, items: recap.built },
    { label: changedLabel, items: recap.changed },
  ];
  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">{recap.title}</Title>
      </Reveal>

      <div className="mt-12 grid grid-cols-2 gap-5">
        {columns.map((column, index) => (
          <Reveal key={column.label} step={index + 1}>
            <Card className="flex min-h-[300px] flex-col gap-6 rounded-[28px] p-8">
              <div className={LABEL}>{column.label}</div>
              <ul className="flex flex-col gap-4">
                {column.items.map((item) => (
                  <li
                    key={item}
                    className="text-2xl leading-snug text-white/85"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          </Reveal>
        ))}
      </div>

      {recap.lesson ? (
        <p className="mt-10 text-3xl text-white/85">
          <MaskedText step={3} delay={0.1}>
            {recap.lesson}
          </MaskedText>
        </p>
      ) : null}
    </Shell>
  );
}

export function ProjectVmem() {
  return (
    <ProjectRecap
      recap={{
        title: (
          <>
            One <Accent>memory</Accent> for every AI
          </>
        ),
        built: [
          "Saves chats, files and notes once, in one place",
          "Links people and projects into a graph",
          "Any AI tool can read it, over MCP",
          "On every surface: web, Chrome extension, desktop, Android",
        ],
        changed: [
          "I use it daily: bookmarks and history in, daily recaps out",
          "Taught me to read code I did not write, by questioning the AI",
          "Recall on my hardest test queries: 78% → 97%",
          "Final-year project: 80%, 2,384 commits alongside Eva",
        ],
        lesson: (
          <>
            Perfect memory means <Accent>capturing everything</Accent>
          </>
        ),
      }}
    />
  );
}

export function ProjectFlowtape() {
  return (
    <ProjectRecap
      recap={{
        title: (
          <>
            Click through once, get a <Accent>test</Accent>
          </>
        ),
        built: [
          "Records a journey through an app",
          "Turns it into a prompt an agent can replay",
          "Hides passwords and NHS numbers before saving",
        ],
        changed: [
          "Tests come from clicking, not writing code",
          "Published on npm",
          "Paused for now. Next: record real use in the dev server, so an agent can walk it as the user",
        ],
      }}
    />
  );
}

export function ProjectRedline() {
  return (
    <ProjectRecap
      recap={{
        title: (
          <>
            See what a change did to <Accent>every page</Accent>
          </>
        ),
        built: [
          "Builds the app before and after a change",
          "Screenshots every page at both",
          "Points to the files most likely responsible",
        ],
        changed: [
          "Visual checks by a tool, not by eye",
          "Used in Eva's own development",
          "Published on npm",
          "Paused for now. I still want the before and after view",
        ],
      }}
    />
  );
}

export function ProjectBee() {
  return (
    <ProjectRecap
      recap={{
        title: (
          <>
            Answers <Accent>during</Accent> the meeting
          </>
        ),
        built: [
          "A desktop app for Windows and Mac",
          "Listens in a meeting",
          "Finds your own notes and short answers",
        ],
        changed: [
          "Presented to the company in November",
          "Its meeting notes and action items were useful",
          "Paused for the projects refactor, back in the coming weeks",
          "Next: control of the whole laptop, an always-on assistant",
        ],
      }}
    />
  );
}
