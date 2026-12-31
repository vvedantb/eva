export const SANDBOX_DELETE_GRACE_MS = 48 * 60 * 60 * 1000;

/** Between two deletes, so that many at once do not wait for each other. */
export const SANDBOX_DELETE_STAGGER_MS = 2000;
