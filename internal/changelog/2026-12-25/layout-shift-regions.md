# Layout shift samples say which part of the page moved

- Each sampled layout shift now also records the part of the page that moved most: shell, sidebar, chat, page or other. No address, text or user content is recorded.
- Read them with `performanceMetrics:summary` as `web.clsShell`, `web.clsSidebar`, `web.clsChat`, `web.clsPage` and `web.clsOther`.
