---
name: slide-creator
description: >-
  Build or edit slides in the Eva deck engine (`/slides/*`: Friday, Annual
  review, Intro, Bee). Encodes the presenter's rules: short copy, no footers,
  no full stops on titles, real logos and real UI, every slide animated, builds
  that play on their own, verified with screenshots. Use when the user says
  /slide-creator, asks for a new slide or deck, or asks to change slide
  content, layout or motion.
disable-model-invocation: true
---

# Slide creator

The decks live in `apps/web/src/routes/_components/deck/`. Read the deck
order file (`slides/<deck>.ts`), one or two neighbouring slides, and
`speakerNotes.ts` before you write a new slide. Copy their patterns.

## 1. Copy

- One idea per slide. The title says it. The visual proves it.
- **No full stop at the end of any slide text:** titles, captions, chat
  messages, tips and answers. A stop inside the text is fine ("One switch.
  Less machinery", "Merged. It is live"). This also covers cover slides and
  text inside `<Accent>`.
- A title is optional. Drop it when the visual makes the point; then centre
  the content and say the headline in the first line of the speaker note.
- **No footers, footnotes or source lines on the slide.** Put sources, dates
  and caveats in a code comment beside the data in the slide file (script
  decks such as Bee), or in `Detail:` / `Figures:` lines in the older Friday
  and Annual notes.
- No subtext paragraphs under the title. If a line needs more than about 12
  words, it belongs in the speaker note.
- State ideas plainly. Do not dress a statement up as a quote.
- A heard question shown as context (above Bee's bar, above a race) is plain
  quoted text, not a chat bubble.
- Humour is dry and understated ("Instead, I did it the old-fashioned way:
  typing"), never cheesy ("like it was 2015"). For a joke line, offer two or
  three options and let the presenter pick.
- Write for the room. Most audiences are not technical: show the benefit, not
  internal counts (commits, lines of code, bundles).
- One slide per idea across the deck. Before you add a slide, check that no
  other slide already shows the same mechanism. Merge or move instead.
- UK English. Follow the organisation's style rules.

## 2. Examples

- Use a real, specific scenario from the audience's own work, not a generic
  one ("Acme", "Widget Co"). For Evalucom: AQP provider onboarding, CHC
  placements, nursing home or domiciliary care work.
- Invented examples must name no real provider, ICB, person or patient, and
  must carry no invented figures. Say in the speaker note that the example is
  invented.
- If something did not happen, say so on the slide: "would have answered", not
  "answered".
- Real facts on a slide need a source: name and date, or the URL that was
  checked, in a code comment beside the data.
- **No unmeasured claims.** No times ("5+ minutes", "minutes per search"),
  accuracy wins or per-meeting costs unless they were measured. Say what the
  animation shows instead ("Bee would have answered before I finished
  typing").
- Comparisons with another product must be fair and checked with the
  presenter. Example: Teams labels speakers correctly; its weakness is
  misheard words, not names.
- Describe today's behaviour without promising it forever. If a feature may
  change (for example, Bee hearing only your own mic), keep it out of
  absolute claims in the notes.

- **A redesign or draft keeps every piece of content from the original slide:**
  titles, labels, captions, list items, answers and steps. Change the motion,
  not the message. Before you finish, diff the on-screen text of the original
  against the new version and add back anything missing.
- Keep "would have" wording wherever the original uses it.

### Drafts

- To try a new take, add it as a draft slide straight after the original
  (`bee-draft-*` id, file in `slides/<deck>/drafts/`), so the presenter can
  compare the two in place.
- When the presenter keeps a draft: move the file over the original, reuse
  the original slide id, merge the original speaker note into it, update its
  step lines, and delete the draft entry and note.
- When asked which of two to keep, start from the point the slide must make,
  check what each version loses, and recommend one. Offer to fold the best
  idea from the other into it.

## 3. Real assets, real UI

- **Named products get their real logo, never a generic icon.**
  1. Look in the product's own repo first (for example `VmemLogo.tsx`, Bee's
     `BeeLogo.tsx`) and port the SVG as a small component.
  2. Otherwise take it from svgl:
     `https://raw.githubusercontent.com/pheralb/svgl/main/static/library/<name>.svg`
     and save it in `apps/web/public/brands/`.
  3. Eva's mark is `EvaDiscMark`. The Grok mark is `GrokMark`.
- Generic icons (Tabler) are only for ideas, never for products.
- **Show UI as the product really draws it.** Port the real component, or
  copy its markup and styles. Examples: Bee's link chips are small pills with
  a favicon (or a file icon for a note), the label and an open-link arrow, not cards. Bee's logo plays its
  real animated states (idle, listening, thinking, searching, tool, done,
  error).
- Site icons use real favicons
  (`https://www.google.com/s2/favicons?domain=<domain>&sz=64`), never a
  letter or a globe.
- Do not commit PNG or other image files without the user's yes. Prefer SVG or
  a runtime URL.

## 4. Motion

- **Every slide animates.** Give it build steps (`steps` in the deck file,
  `useDeckStep()` in the slide), and reveal content with `cueTransition` and
  the springs in `_components/motion/tokens.ts`.
- **Builds play on their own.** The deck auto-plays each step (1.1 s first,
  then 1.5 s apart). When a step needs reading or talking time, set `autoMs`
  on the slide, one value per step. Do not add manual slides.
- Next and back move whole slides. In the presenter window both start the
  slide from step 0 and the build replays; it shows no step counter. On the
  stage, back lands on the finished slide.
- Use a `Camera` shot per step. Zoom in on small UI (a notch, a chip, a
  button) when it is the point of the step, then pull back. The last shot
  shows every key element; never end zoomed in with content cut off.
- Check that no element covers another at any step (a search window over
  the question, a bubble under a card).
- Show a flow with connecting lines (`DrawPath`, `dot`) or drawn arrows
  (a chevron in the path) between the pieces, in reading order.
- Typing animations: show results only after the query is fully typed, and
  give each search time to read (about 2.6 s each).
- A slide that cycles examples can loop after its last step (see
  `useLoopedStep` in `bee/b05-web.tsx`) so it never sits still.
- A panel that grows under a moving `Camera` uses a grid-rows transition, not
  Motion's `height: "auto"`, which mis-measures and overshoots.
- Use `layoutId` morphs (`SHARED` ids, `morph: true` on the second slide) for
  four or five key pairs per deck, not more.
- Keep effects light:
  - glow sits behind cards, never on top;
  - use a softer glow on light slides;
  - no light sweep across the whole slide;
  - `Sheen` only on a hero element.
- Do not add `prefers-reduced-motion` checks. This app does not use them.
- Never put a live `filter: blur()` on a spinning element.

## 5. Theme

- Light slides set `theme: "light"`. Inside them, `text-white` and
  `bg-white/*` flip to ink, so use `text-[#fff]` for true white on a brand
  fill.
- Brand decks (Bee) use their own palette (`BEE`, `BEE_CARD`) and fonts, set
  with `brand` on the route.

## 6. Code rules

- React Compiler is on:
  - no `useMemo` or `useCallback`;
  - no `useEffect` unless it is a real external timer.
- No `as`, `any`, `unknown` or non-null `!`.
- Use `m` from `motion/react`, not `motion`.
- Keep shared slide parts in the deck's `_parts/` folder.

## 7. Speaker notes

Each slide has a note in `speakerNotes.ts`, keyed by slide id. Write it as a
script the presenter reads out, in their own voice
(https://github.com/vvedantb/skills/tree/main/skills/vedant-voice; the Bee
deck is the model):

- one spoken sentence per line, opening with "So…", contractions, "cos";
- a review of past work tells events in past tense ("I built", "it went from"), but how things work now, current state and takeaways stay present ("now, with Eva, it's cloud workspaces"); use judgement per sentence;
- match the audience. Ask who is in the room before writing notes. For a technical audience (a manager, other developers), tell the story (the problem, the decision, the trade-off, what changed) and never define common terms. Teach from zero only for a non-technical room (the Bee deck);
- start the line where a build step lands with `→ `, so the presenter can keep
  in time with the auto-build;
- end on the slide's own point. Add a bridge to the next slide only when the link adds meaning (a section change, a "but" or "so that's why"). Never announce the next slide's title ("Next, X"), so its reveal still lands;
- no `If asked:`, `Detail:` or `Next:` sections: the note is only what the
  presenter says;
- a blank opening slide has no note.

**Write as the presenter, in their role.** The presenter is a developer, not a
commissioner or account manager. Never script them as having provider calls,
or explaining DSPT, CHC or FNC rules. Keep domain examples on the slide and
the spoken line generic ("say someone asks a question nobody knows off the
top of their head"). When unsure what they would say, ask.

When slides move, are added or are removed:

1. Check any bridge lines on both sides of each gap still make sense.
2. Fix any "slide 23" style number references.

## 8. Verify and finish

1. Run prettier, then `npx tsc -p tsconfig.json --noEmit` from `apps/web`.
2. Check with agent-browser on the running dev server. Open
   `/slides/<deck>?slide=<n>` and wait for the auto-build. Save screenshots to
   `/tmp/checks/` and look at them before you say a slide is done.
3. Add a line to the monthly changelog in `internal/changelog/`.
4. In the reply, name every visible change. Mark your own choices
   "(not asked for)".
