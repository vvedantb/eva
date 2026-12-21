# Key to turn on Select element in the preview

- New rebindable shortcut "Select element in preview" (Sandbox group, default `C`). It does the same as the toolbar's Select element button, so a person can comment, press C, click the next element and comment again.
- It works with focus in Eva or inside the preview page. Eva sends the resolved binding and its label to the injected script with the toolbar state. A direct sandbox link uses the default `C`.
- It does not fire while typing in an input, textarea, select or contenteditable (in Eva or in the page, including the shadow-DOM comment card), on key repeat, or when the modifiers differ, so Ctrl/Cmd+C still copies.
- The toolbar tooltip now reads "Select element (C)", or the person's own binding.
- Esc with a selected element still clears the selection. Esc with no selection now leaves select mode, in the page and in Eva.
- Phone: no change. The phone preview has no keyboard flow for comments.
- Both Comments drawers (Eva's and the injected direct-link one) have a Select element icon button left of the close button. Its tooltip shows the shortcut. It turns select mode on and the drawer stays open, so a new comment shows in the list. The "Select element" label now comes from `PREVIEW_COMMENTS_COPY.selectElement` for the toolbar and both drawers.
