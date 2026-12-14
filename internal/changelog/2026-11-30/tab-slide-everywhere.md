# Every tab set slides its content

- The package `TabsTransition` slide now also runs on: the Sessions and Reviews sidebars (Active / Archived, Open / Closed / All), the PR composer (Comment / Review), doc comments (Open / Resolved), the automation email (Preview / Edit) and trigger (Schedule / Event), the Group tasks dialog (New / Existing), and the chat UI / Text reply tabs
- The two sidebars swapped their crossfade for the slide. The Radix panels inside the slide use `forceMount` so the outgoing panel stays visible while it leaves
