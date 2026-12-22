# Shorter preview comment answers and visual-change lists

## Before

- Sampled 600 recent prod replies: top-level replies had a median of 1,090 characters (p90 2,629), and thread replies 611.
- Session answers to preview comments ran 1,100 to 1,300 characters, mostly "Visible changes" lists with pixel widths.
- `SHORT_REPLY_RULE` banned every "what I did not do", which could hide "I did not test this".

## After

- `VISUAL_CHANGE_INSTRUCTION` asks only for visible choices nobody asked for, one short line each, with no measurements or before/after detail. Changes that follow from the ask are skipped. The list is still never dropped.
- `buildAnnotationPrompt` ends with `SHORT_REPLY_RULE`, so session answers to preview comments are short too, not only coordinator answers.
- `SHORT_REPLY_RULE` bans only "I changed no code", so Eva still says when it did not test something.
