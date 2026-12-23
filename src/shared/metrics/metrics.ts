import { Counter, Histogram, Registry } from '@prometheus-io/client';

/**
 * Everything the API measures about itself. Labels only take values from a short fixed
 * list, such as route patterns and status codes: an id or an email address in a label
 * would create a new time series for each customer and expose who they are.
 */
export const registry = new Registry();
const registers = [registry];

export const httpRequests = new Counter({
  name: 'http_requests_total',
  help: 'Answered requests by route pattern and status. 499: the client left first.',
  labelNames: ['method', 'route', 'status'],
  registers,
});

export const httpDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Time from receiving a request to sending the whole answer.',
  labelNames: ['method', 'route'],
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers,
});

export const cacheReads = new Counter({
  name: 'cache_reads_total',
  help: 'Cache reads. error: Redis did not answer and the memory store was used.',
  labelNames: ['result'],
  registers,
});

export const checkouts = new Counter({
  name: 'checkouts_total',
  help: 'Attempts to place an order. rejected: refused by a rule, such as too little stock.',
  labelNames: ['result'],
  registers,
});

export const transactionRetries = new Counter({
  name: 'mongodb_transaction_retries_total',
  help: 'Transactions run again, mostly because two requests changed the same document.',
  registers,
});
