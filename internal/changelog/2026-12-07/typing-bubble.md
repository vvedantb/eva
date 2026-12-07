# Typing bubble in every chat

- Typing now shows as an iMessage-style bubble at the bottom of the chat: three dots that fade in turn and a two-dot tail, on web and phone.
- Eva or Ave typing alone: the bubble only. Teammates typing: their avatars beside it (up to three, the last "+N"); Eva joins the cluster with her icon when a teammate types too. Screen readers hear "Ada and Eva are typing".
- Bubble chats (Eva's project chat, Ave) show it for the whole turn until a reply or a question arrives. Sessions and quick tasks show it only until the first step or word, so steps still show as they come.
- Web: `ChatBody` owns typing presence and renders one typing row as the chat's last item; the composer only sends your typing (`PromptInputTypingBridge`). `ChatTypingLayer`, `BotTypingLine` and the floating `TypingIndicator` are gone; task comment composers use `TypingBubble` too.
- Shared: `chatTypers`, `typingBubbleAvatars`, `typingAnnouncement` and `liveTurnShowsTypingBubble` in `@eva/shared/typingPresence`.
