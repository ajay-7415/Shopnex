import http from 'node:http';
import { performance } from 'node:perf_hooks';

export interface CallOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  token?: string;
  body?: unknown;
  /** Statuses that are a correct answer, such as 400 for a sold-out product. */
  expected?: number[];
  headers?: Record<string, string>;
}

export interface OperationSummary {
  requests: number;
  perSecond: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  /** Failed requests by status code, or by error code when no response came. */
  errors: Record<string, number>;
}

const REQUEST_TIMEOUT_MS = 60_000;

/** Error answers are short, so the API sends them uncompressed. */
function messageOf(body: Buffer): string {
  try {
    return (JSON.parse(body.toString()) as { message: string }).message;
  } catch {
    return 'with an unreadable body';
  }
}

function percentile(sorted: number[], fraction: number): number {
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * fraction));
  return Number((sorted[index] ?? 0).toFixed(1));
}

/** Sends requests over kept-alive connections and records how long each named operation takes. */
export class LoadClient {
  private readonly agent = new http.Agent({ keepAlive: true });
  private durations = new Map<string, number[]>();
  private errors = new Map<string, Record<string, number>>();
  private startedAt = performance.now();

  constructor(private readonly port: number) {}

  reset(): void {
    this.durations = new Map();
    this.errors = new Map();
    this.startedAt = performance.now();
  }

  /** Resolves to whether the answer was an expected one. */
  async call(name: string, path: string, options: CallOptions = {}): Promise<boolean> {
    const started = performance.now();
    let failure: string | null = null;
    try {
      const { status, body } = await this.send(path, options);
      if (!(options.expected ?? [200, 201]).includes(status)) {
        failure = `${status} ${messageOf(body)}`;
      }
    } catch (error) {
      failure = (error as NodeJS.ErrnoException).code ?? String(error);
    }
    const durations = this.durations.get(name) ?? [];
    durations.push(performance.now() - started);
    this.durations.set(name, durations);
    if (failure) {
      const errors = this.errors.get(name) ?? {};
      errors[failure] = (errors[failure] ?? 0) + 1;
      this.errors.set(name, errors);
    }
    return failure === null;
  }

  private send(path: string, options: CallOptions): Promise<{ status: number; body: Buffer }> {
    const payload = options.body === undefined ? undefined : JSON.stringify(options.body);
    return new Promise((resolve, reject) => {
      const request = http.request(
        {
          host: '127.0.0.1',
          port: this.port,
          path: `/api/v1${path}`,
          method: options.method ?? 'GET',
          agent: this.agent,
          timeout: REQUEST_TIMEOUT_MS,
          headers: {
            // As browsers send, so the API spends the time to compress its answers.
            'accept-encoding': 'gzip',
            ...(options.token && { authorization: `Bearer ${options.token}` }),
            ...(payload && {
              'content-type': 'application/json',
              'content-length': Buffer.byteLength(payload),
            }),
            ...options.headers,
          },
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('error', reject);
          response.on('end', () =>
            resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks) }),
          );
        },
      );
      request.on('timeout', () => request.destroy(new Error('Timed out')));
      request.on('error', reject);
      request.end(payload);
    });
  }

  summarize(): Record<string, OperationSummary> {
    const seconds = (performance.now() - this.startedAt) / 1000;
    const summaries = [...this.durations].map(([name, durations]) => {
      const sorted = durations.sort((a, b) => a - b);
      const summary: OperationSummary = {
        requests: sorted.length,
        perSecond: Number((sorted.length / seconds).toFixed(1)),
        p50Ms: percentile(sorted, 0.5),
        p95Ms: percentile(sorted, 0.95),
        p99Ms: percentile(sorted, 0.99),
        maxMs: percentile(sorted, 1),
        errors: this.errors.get(name) ?? {},
      };
      return [name, summary] as const;
    });
    return Object.fromEntries(summaries);
  }

  close(): void {
    this.agent.destroy();
  }
}
