export interface ITransactionRunner {
  /**
   * Runs the operation in a transaction, again if it conflicts with another one.
   * `contended` names what it changes that others are likely to change at the same time.
   * Operations that share a name take turns instead of conflicting. This only saves
   * retries: the transaction is what keeps the data right.
   */
  run<T>(operation: () => Promise<T>, contended?: string[]): Promise<T>;
}
