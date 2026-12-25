const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 30_000;

type TokenOptions = { template?: string; skipCache?: boolean };

type ClerkSession = {
  id: string;
  status: string;
  expireAt: Date;
  getToken: (options: TokenOptions) => Promise<string | null>;
};

function waitForNetwork(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      globalThis.removeEventListener?.("online", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    globalThis.addEventListener?.("online", done);
  });
}

/**
 * Convex signs the app out for good when a token request fails, so a network
 * failure waits here for the network. An answer from Clerk is never retried,
 * and the wait yields no token once its session ends, expires or changes.
 * React Native has no `online` event, so there only the timer ends the wait.
 */
export async function getTokenThroughOutage(
  clerk: { session?: ClerkSession | null },
  options: TokenOptions,
  isClerkAnswer: (error: Error) => boolean,
): Promise<string | null> {
  const sessionId = clerk.session?.id;
  const liveSession = () =>
    clerk.session?.id === sessionId && clerk.session?.status === "active"
      ? clerk.session
      : null;

  let session = liveSession();
  let delay = FIRST_RETRY_MS;
  while (session) {
    try {
      const token = await session.getToken(options);
      return liveSession() ? token : null;
    } catch (error) {
      if (!(error instanceof Error) || isClerkAnswer(error)) throw error;
    }
    const expiresAt = session.expireAt.getTime();
    await waitForNetwork(Math.min(delay, expiresAt - Date.now()));
    if (expiresAt <= Date.now()) return null;
    delay = Math.min(delay * 2, MAX_RETRY_MS);
    session = liveSession();
  }
  return null;
}
