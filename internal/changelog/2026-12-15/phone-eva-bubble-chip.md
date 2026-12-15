# Phone: Eva bubble text and suggestion chip

- Eva reply bubbles on the phone take the full row width. The shrink-to-text bubble (`self-start`) measured 0 wide around the markdown's `flex: 1` blocks, so text wrapped one character per line.
- The coordinator exchange sheet gives Eva's side a fixed 95% width for the same reason.
- Composer suggestion chips cut long text to 36 characters with "…". The full text is still sent when tapped.
