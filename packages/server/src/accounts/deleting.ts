/** #109: true while the user's account deletion waits out its 7-day undo window (no imports: auth and profile use it). */
export function isDeleting(user: object): boolean {
  const at = (user as { deletionAt?: unknown }).deletionAt;
  return at !== null && at !== undefined;
}
