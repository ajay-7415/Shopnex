export interface ITransactionRunner {
  run<T>(operation: () => Promise<T>): Promise<T>;
}
