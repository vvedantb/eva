# Preview comment cards show the author's initials avatar

- The comments drawer card (web, injected copy) and the phone comments sheet show the author's initials avatar before the name.
- Web and injected: 20 px disc, `bg-accent-soft` / `text-accent-soft-foreground`, as the chat's small avatar. Phone: the chat's 16 px `InitialsAvatar`.
- Initials come from the author display name with `userInitials`, now also exported as `@eva/shared/userInitials` for the injected bundle.
- The injected theme carries `avatarBg` / `avatarText`, measured by `readPreviewToolbarTheme` and in the regenerated fallback palette.
