# Segmented tabs render again

- Removing the overrides (#1638) dropped the Tabs default variant and the pill styles, so the Active / Archived switch and the other segmented tabs lost their track and pill
- The 16 segmented tab lists now pass `variant="segmented"`, and `globals.css` imports the package `tabs.css` and `tabs-pills.css`. Removed the eva `.tabs-segmented` rules and the `.t-side-panel-arrow` copy, which the package now provides
