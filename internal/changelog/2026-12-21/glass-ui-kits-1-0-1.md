# Glass on more controls: ui and native-ui 1.0.1

## Before
- Web used `@vvedantb/ui` 0.106.6 and the phone app used `@vvedantb/native-ui` 0.56.1.
- Some controls and menus had no glass effect.
- Phone lists showed grey placeholder rows while they loaded.

## After
- Web, shared and phone use 1.0.1 of the kits, which add the missing glass.
- Phone lists show nothing until their data arrives.
- The phone's pull request code tab shows the same spinner as the other diff screens.

## Decisions
- native-ui 1.0.0 removed its skeleton components, so the phone placeholders were deleted, not rebuilt.
