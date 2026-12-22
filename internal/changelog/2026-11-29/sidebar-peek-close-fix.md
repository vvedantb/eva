# Unpinned sidebar closes with list groups open

- The close guard now looks only for open menus and popovers (`aria-haspopup` with `aria-expanded`)
- Before, any expanded list group in the panel, such as a session group, kept the panel open for good
