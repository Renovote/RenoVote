/**
 * The default `users.name` for a person who never set one (see server/database/schema.ts).
 * It is a placeholder, not a name, so the Help panel must not send it.
 */
export const PLACEHOLDER_USER_NAME = "User";

/**
 * The name to give the Help panel for a person, or undefined when they have none of their
 * own: their first and last name if set, otherwise `name` unless it is the placeholder.
 */
export function helpUserName(user: { name?: string | null; firstName?: string | null; lastName?: string | null }): string | undefined {
  const full = [user.firstName, user.lastName].map((part) => part?.trim()).filter(Boolean).join(" ");
  if (full) return full;
  const name = user.name?.trim();
  return name && name !== PLACEHOLDER_USER_NAME ? name : undefined;
}
