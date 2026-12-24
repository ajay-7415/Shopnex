import mongoose from 'mongoose';
import { ITransactionRunner } from '../../application/interfaces/ITransactionRunner';
import { transactionRetries } from '../../shared/metrics/metrics';

/** The last operation in line for each name, of this process only. Others still conflict. */
const lastInLine = new Map<string, Promise<void>>();

async function takeTurns<T>(names: string[], operation: () => Promise<T>): Promise<T> {
  const before = names.map((name) => lastInLine.get(name));
  let leave = (): void => undefined;
  const turn = new Promise<void>((resolve) => (leave = resolve));
  // Joining every line in one step means two operations can never wait for each other.
  for (const name of names) lastInLine.set(name, turn);

  try {
    await Promise.all(before);
    return await operation();
  } finally {
    leave();
    for (const name of names) {
      if (lastInLine.get(name) === turn) lastInLine.delete(name);
    }
  }
}

export class MongoTransactionRunner implements ITransactionRunner {
  run<T>(operation: () => Promise<T>, contended: string[] = []): Promise<T> {
    let attempts = 0;
    return takeTurns(contended, () =>
      mongoose.connection.transaction(() => {
        if (attempts++ > 0) transactionRetries.inc();
        return operation();
      }),
    );
  }
}
