# Coordinator chat: one Eva bubble per topic

- A coordinator turn that answers unrelated messages wraps each answer in `<reply to="ID">…</reply>`; `saveResult` splits it into one assistant row per part (`_projects/replyParts.ts`, `@eva/shared/coordinatorReplyParts`).
- Each part stores `replyQuote` (message id and first words); web and phone show it as a quote card in the Eva bubble that jumps to the quoted message.
- One answered message, related asks, automatic wake turns, quiet replies and thread turns still post one bubble with no quote.
- The coordinator prompt tags quiet posts with their message id and names the message that started the turn.
- Web `QuoteCard` is shared by citations and reply quotes; phone `QuoteCard` is pressable.
