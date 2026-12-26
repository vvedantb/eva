# Eva recognises the preview address of your own computer

## Before

- Eva did not know the address of a preview on a computer. It did the full check on each open, a preview link could not use the Eva tab that was already open, and a redirect to a full address left Eva's preview.

## After

- `PREVIEW_ORIGIN_PATTERN` and the preview proxy accept the computer's tunnel address, so all three work as in the cloud. The signed health check still decides whether a saved address is used.
