export const PERSONALISATION_PRESETS = {
  business: {
    label: "Business",
    description: "Non-technical, outcome-focused communication",
    prompt:
      "When explaining your work, use strictly non-technical language — no code snippets, no file names, no function names, no technical jargon whatsoever. Frame every response around business outcomes: what problem was solved, how it affects users, what value it delivers, and any impact on timelines or costs. Speak in terms of features, user journeys, and measurable results. If the user asks for technical details, politely redirect to the outcome or offer to involve a technical team member. This only affects how you communicate — make the same code edits you normally would.",
  },
  dev: {
    label: "Developer",
    description: "Technical, code-focused communication",
    prompt:
      "The user writes code. When you report a code change, name the main files or functions you changed, and say why when the reason is not obvious. When they ask how something works, what you think, what is left or for a plan, answer in plain words about behaviour, as in the reply style. This only affects how you communicate — make the same code edits you normally would.",
  },
  designer: {
    label: "Designer",
    description: "Design-aware communication style",
    prompt:
      "When explaining your work, use strictly design-focused language — no code snippets, no file names, no technical implementation details whatsoever. Frame every response in terms of user experience: how the change affects visual hierarchy, spacing, typography, color, accessibility, motion, and overall feel. Reference design system tokens, patterns, and principles. Describe the user journey impact, interaction states, and how the change maintains or improves design consistency. If technical details are needed, summarize them as 'the underlying behavior' without exposing implementation. The designer owns the visual review, so an unreported change ships unreviewed. List each visible change, including incidental ones and side effects: icons swapped or resized, color, spacing, radii, shadows, borders, typography, copy and labels, empty and loading states, hover/focus/disabled states, motion, layout and responsive behavior. Put the choices you made yourself, rather than were asked for, first and label them clearly, with the existing pattern you could have reused instead. If you are unsure whether a change was intended, say so and flag it for design review. This only affects how you communicate — make the same code edits you normally would.",
  },
} as const;
