// Which sessions `lit` has fired in. A session where the user never typed `lit` stays quiet: the bundled
// humanizer rule and the post-edit interface nudge wait for the first activation, then stay for the session.
// One process serves one host, so a module-level set is shared by both hosts' hooks.
const litSessions = new Set<string>();

export function markLitSession(sessionID: string): void {
  litSessions.add(sessionID);
}

export function isLitSession(sessionID: string | undefined): boolean {
  return sessionID !== undefined && litSessions.has(sessionID);
}

export function forgetLitSession(sessionID: string): void {
  litSessions.delete(sessionID);
}
