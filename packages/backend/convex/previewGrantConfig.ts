/** Issuer claim on preview grants. Distinct from the sandbox-auth JWT issuer. */
export const PREVIEW_GRANT_ISSUER = "eva-preview";

/** Audience claim on preview grants, so a sandbox-auth JWT cannot be replayed here. */
export const PREVIEW_GRANT_AUDIENCE = "eva-preview";

export const PREVIEW_GRANT_TTL_SECONDS = 60;

export const PREVIEW_SESSION_TTL_SECONDS = 60 * 60;

export const PREVIEW_SESSION_COOKIE = "__eva_preview_session";

export const PREVIEW_GRANT_PARAM = "__eva_grant";

export const PREVIEW_COMMENTS_AUDIENCE = "eva-preview-comments";

export const PREVIEW_COMMENTS_TTL_SECONDS = PREVIEW_SESSION_TTL_SECONDS;
