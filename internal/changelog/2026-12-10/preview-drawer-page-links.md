# Page headings in the Comments drawer open that page

- In the drawer's "All comments" view, each page heading (for example `/settings`) is now a link to that page. The current page's heading stays plain text.
- Eva's drawer loads the path in the preview the same way the address bar does: `navigatePreviewIframe` in `PreviewNavBar.tsx` is now shared by both. The drawer stays open and stays on "All comments".
- The direct-link drawer goes to the path on the same origin. A full page load would close the drawer, so it saves its scope in `sessionStorage` and opens again on "All comments" after the load.
- Hover style: the heading turns to the foreground colour and is underlined, with a pointer cursor. No icon.
