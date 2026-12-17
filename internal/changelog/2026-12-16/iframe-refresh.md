# Faster embedded app previews

- Reload the current iframe document directly, preserving its route, query and fragment. If the frame cannot acknowledge reload, navigate to a clean path without the original grant.
- Reuse verified proxy origins for app iframes. Check access and sandbox ownership for each open and sign a fresh grant.
- When the app already listens, schedule due background checks separately. Keep recovery for unavailable apps.
