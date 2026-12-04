/**
 * An error whose message is written for restaurant staff and is safe to show on screen.
 * Anything else that goes wrong is replaced with a generic friendly message.
 */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

export const GENERIC_ERROR = "Something went wrong. Please try again.";

export function friendlyMessage(err: unknown): string {
  return err instanceof UserError ? err.message : GENERIC_ERROR;
}
