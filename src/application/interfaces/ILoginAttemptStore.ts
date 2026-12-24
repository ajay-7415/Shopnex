/**
 * Slows down password guessing without letting a guesser keep the customer out.
 *
 * Attempts are counted twice: for the email together with the client's network, and for the email
 * alone with a much higher limit. Emails without an account are counted too, so that signing in
 * does the same work for every email.
 */
export interface ILoginAttemptStore {
  /**
   * Counts an attempt before the password is checked, so that parallel guesses cannot all slip
   * in under the limit. Returns false if this attempt is over a limit and must be refused.
   */
  reserve(email: string, ip: string | null | undefined): Promise<boolean>;
  /** After a sign-in: forgets this network's attempts and takes back the one just counted. */
  succeed(email: string, ip: string | null | undefined): Promise<void>;
  /** After a password reset: forgets every attempt on the email. */
  clear(email: string): Promise<void>;
}
