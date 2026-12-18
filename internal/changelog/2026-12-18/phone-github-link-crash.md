# Phone: GitHub links in chat no longer crash Android

- Android crashed with `Unable to find parentView for tag` when a chat reply with a GitHub link re-rendered. The link's GitHub icon was a `View` inside a link `<Text>` nested in the markdown paragraph `<Text>`. Fabric has no native parent for that `View`, so removing it crashed.
- Phone GitHub links now show text only. The web keeps its GitHub mark.
- New lint rule `eva/no-view-in-text` (phone and shared code): no `View`, `Pressable`, `Image`, Svg or icon inside a React Native `<Text>`.
