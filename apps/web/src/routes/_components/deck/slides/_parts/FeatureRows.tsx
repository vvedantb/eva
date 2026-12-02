import type { ReactNode } from "react";
import { Card, Reveal, Shell, Title } from "../../_components/DeckPrimitives";
import { MaskedText } from "../../_components/motion";

export interface Feature {
  name: string;
  line: string;
}

/**
 * Rows of titled cards, one row per build step, with an optional closing line
 * on the step after the last row.
 */
export function FeatureRows({
  title,
  rows,
  columns,
  lesson,
}: {
  title: ReactNode;
  rows: readonly (readonly Feature[])[];
  columns: 2 | 3 | 4;
  lesson?: ReactNode;
}) {
  const grid =
    columns === 4
      ? "grid-cols-4"
      : columns === 3
        ? "grid-cols-3"
        : "grid-cols-2";
  return (
    <Shell className="py-12">
      <Reveal>
        <Title size="md">{title}</Title>
      </Reveal>

      <div className="mt-12 flex flex-col gap-4">
        {rows.map((row, index) => (
          <Reveal key={row[0]?.name} step={index + 1}>
            <div className={`grid ${grid} gap-4`}>
              {row.map((feature) => (
                <Card
                  key={feature.name}
                  className="flex h-[150px] flex-col rounded-[24px] p-6"
                >
                  <div className="text-xl font-semibold text-white">
                    {feature.name}
                  </div>
                  <div className="mt-auto text-lg leading-snug text-white/65">
                    {feature.line}
                  </div>
                </Card>
              ))}
            </div>
          </Reveal>
        ))}
      </div>

      {lesson ? (
        <p className="mt-10 text-3xl text-white/85">
          <MaskedText step={rows.length + 1} delay={0.1}>
            {lesson}
          </MaskedText>
        </p>
      ) : null}
    </Shell>
  );
}
