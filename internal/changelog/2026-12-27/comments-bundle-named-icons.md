# Comments bundle reads only the icons it uses

## Before

- `@vvedantb/ui` 2.0.3 added its own icon set behind an `export *` barrel.
- The comments build read all of it: 455 files from the set, 1973 inputs in total, over the `build.commentsInputs` limit of 1900.
- Unused icons were already dropped from the output.

## After

- The build plugin that trimmed Tabler imports now trims the kit's icon set too.
- 96 files from the set and 1680 inputs in total. The limit is unchanged.
- The bundle is 338 of 340 KiB gzip, up from 337.
