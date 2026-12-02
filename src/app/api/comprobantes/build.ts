/** The deploy, in every month's version: a new build may change the wire. */
export const BUILD = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local';
