import { parseArgs, ParseArgsConfig } from 'node:util';
import mongoose from 'mongoose';

export const BUYER_PASSWORD = 'LoadTest-Passw0rd!';

const DATABASE_PREFIX = 'shopnex_loadtest';

/**
 * Seeding drops the database and running adds orders to it, so a name with the
 * load test prefix is required.
 */
export function databaseUri(): string {
  const uri =
    process.env.LOADTEST_MONGODB_URI ??
    `mongodb://127.0.0.1:27017/${DATABASE_PREFIX}?replicaSet=rs0`;
  const name = new URL(uri).pathname.slice(1);
  if (!name.startsWith(DATABASE_PREFIX)) {
    throw new Error(
      `LOADTEST_MONGODB_URI must name a database starting with '${DATABASE_PREFIX}', not '${name}'`,
    );
  }
  return uri;
}

export async function connect(): Promise<mongoose.mongo.Db> {
  await mongoose.connect(databaseUri(), { autoIndex: false, serverSelectionTimeoutMS: 5_000 });
  const { db } = mongoose.connection;
  if (!db) throw new Error('MongoDB connected without a database');
  return db;
}

/** Reads `--name value` options, all of them whole numbers. */
export function numberOptions<T extends Record<string, number>>(defaults: T): T {
  const options: ParseArgsConfig['options'] = {};
  for (const name of Object.keys(defaults)) options[name] = { type: 'string' };
  const { values } = parseArgs({ options, strict: false });
  const parsed = Object.entries(defaults).map(([name, fallback]) => {
    const value = values[name] === undefined ? fallback : Number(values[name]);
    if (!Number.isSafeInteger(value) || value < 0) throw new Error(`--${name} must be a number`);
    return [name, value];
  });
  return Object.fromEntries(parsed) as T;
}

/** Small seeded generator (mulberry32), so every run sees the same data and the same requests. */
export function createRandom(seed: number) {
  let state = seed;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (below: number): number => Math.floor(next() * below);
  return {
    next,
    int,
    pick: <T>(items: readonly T[]): T => items[int(items.length)],
    /** Favours low numbers: a few products get most of the traffic, as in a real shop. */
    skewed: (below: number): number => Math.floor(next() ** 3 * below),
  };
}

export type Random = ReturnType<typeof createRandom>;
