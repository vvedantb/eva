import { useEffect } from "react";
import type { KeyboardEvent } from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { cn, Button } from "@vvedantb/ui";
import type { DeckSlide } from "../slides/types";
import { getSpeakerNotes } from "../speakerNotes";
import { DeckStepContext } from "./DeckPrimitives";
import { DeckThemeScope } from "./DeckThemeScope";
import {
  BRAND_CLASS,
  BRAND_STAGE,
  DECK_TONES,
  SECTION_CLASS,
} from "./deckTone";
import type { DeckBrand } from "./deckTone";
import { DeckAmbient } from "./DeckAmbient";
import { STAGE_PERSPECTIVE } from "./DeckCamera";
import { DESIGN_H, DESIGN_W, useStageScale } from "./deckStage";
import {
  autoStepDelay,
  handleStepKey,
  isTypingTarget,
  useDeckNavigation,
} from "./deckNavigation";
import type { DeckNavigation } from "./deckNavigation";
import { deckSyncRef } from "./deckSyncRef";
import { postDeckMessage } from "./presenterSync";
import { PresenterClock } from "./PresenterClock";
import { PresenterNextUp, PresenterNotes } from "./PresenterNotes";

interface PresenterViewProps {
  slides: readonly DeckSlide[];
  slide: number;
  onNavigate: (slide: number) => void;
  basePath: string;
  brand?: DeckBrand;
}

/**
 * The second screen: the live slide at its current build step on the left, the
 * script on the right. It drives the same navigation machine as the stage and
 * mirrors every move over `BroadcastChannel`, so either window can lead.
 */
export function PresenterView({
  slides,
  slide,
  onNavigate,
  basePath,
  brand = "eva",
}: PresenterViewProps) {
  const nav = useDeckNavigation(slides, slide, onNavigate, (next, step) =>
    postDeckMessage({ deck: basePath, slide: next, step }),
  );
  const { scale: stageScale, measure: measureStage } = useStageScale();
  const syncRef = deckSyncRef(basePath, (stageSlide, stageStep) => {
    const stageIsBehindPreview = stageSlide === slide && stageStep <= nav.step;
    if (stageIsBehindPreview) return;
    nav.applyRemote(stageSlide, stageStep);
  });

  const slideNav: DeckNavigation = {
    ...nav,
    next: () => nav.goTo(slide + 1),
    prev: () => nav.goTo(slide - 1),
  };

  const { entry, step, total } = nav;

  const previewPlaysNextStep =
    (nav.direction > 0 || step === 0) && step < entry.steps;
  const applyStepWithoutBroadcast = nav.applyRemote;
  useEffect(() => {
    if (!previewPlaysNextStep) return;
    const timer = setTimeout(
      () => applyStepWithoutBroadcast(slide, step + 1),
      autoStepDelay(entry, step),
    );
    return () => clearTimeout(timer);
  }, [previewPlaysNextStep, applyStepWithoutBroadcast, slide, step, entry]);
  const upcoming = slide < total ? slides[slide] : undefined;
  const theme = entry.theme ?? "dark";

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (isTypingTarget(event.target)) return;
    handleStepKey(event, slideNav);
  }

  return (
    <div
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      ref={(el) => {
        if (!el) return;
        el.focus();
        return syncRef(el);
      }}
      className="fixed inset-0 flex bg-zinc-950 font-sans text-white outline-none select-none"
    >
      <div className="flex w-[58%] min-w-0 flex-col gap-5 p-6">
        <div
          ref={measureStage}
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
        >
          <div
            style={{
              width: DESIGN_W,
              height: DESIGN_H,
              transform: `scale(${stageScale})`,
              transformOrigin: "center",
              perspective: STAGE_PERSPECTIVE,
              perspectiveOrigin: "50% 50%",
            }}
            className={cn(
              "relative shrink-0 overflow-hidden rounded-[20px] ring-2 ring-white/10",
              DECK_TONES[theme].stage,
              BRAND_CLASS[brand],
              BRAND_STAGE[brand],
              entry.section && SECTION_CLASS[entry.section],
            )}
          >
            <DeckAmbient theme={theme} />
            <DeckThemeScope theme={theme}>
              <DeckStepContext key={entry.id} value={step}>
                <entry.Component />
              </DeckStepContext>
            </DeckThemeScope>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-4">
          <span className="font-mono text-sm tabular-nums text-white/40">
            {slide} / {total}
          </span>
          <span className="min-w-0 flex-1 truncate text-base font-medium text-white/85">
            {entry.title}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Previous"
              onClick={slideNav.prev}
              className="text-white/60 hover:bg-white/10 hover:text-white"
            >
              <IconChevronLeft />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next"
              onClick={slideNav.next}
              className="text-white/60 hover:bg-white/10 hover:text-white"
            >
              <IconChevronRight />
            </Button>
          </div>
        </div>
      </div>

      <div className="flex w-[42%] min-w-0 flex-col border-l border-white/10 bg-white/[0.02]">
        <div className="flex shrink-0 items-center justify-between gap-4 px-8 pt-7 pb-4">
          <h2 className="text-[11px] font-medium tracking-[0.22em] text-white/45 uppercase">
            Speaker notes
          </h2>
          <PresenterClock />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-10">
          <PresenterNotes notes={getSpeakerNotes(entry.id)} />
          <PresenterNextUp title={upcoming?.title} number={slide + 1} />
        </div>
      </div>
    </div>
  );
}
