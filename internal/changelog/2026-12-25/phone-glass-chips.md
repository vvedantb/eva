# Phone chips above the message box get icons and glass

## Before
- The chips above the message box on the phone were flat grey pills with text only. The web chips have icons and glass.

## After
- Each chip has an icon, the same one as on the web where the web has that chip.
- The chips are glass: the messages behind them show through, blurred.

## Decisions
- One `GlassChip` holds the look. The native-ui `FloatingSurface` was rejected: on Android its two fills hide almost all of the blur.
- Android blurs only a `BlurTargetView`, so the message list sits in one.
- The chips are solid on Android 11 and older (blur is slow there) and with Reduce Transparency on.
