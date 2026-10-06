export function isUnauthorizedError(error: Error): boolean {
  return (error as { status?: number }).status === 401 || /^401: .*Unauthorized/.test(error.message);
}
