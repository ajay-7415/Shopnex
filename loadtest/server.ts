import { ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { databaseUri } from './config';
import { apiEnvironment } from './environment';

export interface ProcessStats {
  eventLoopP50Ms: number;
  eventLoopP99Ms: number;
  eventLoopMaxMs: number;
  cpuPercent: number;
  heapUsedMb: number;
  peakRssMb: number;
}

const root = path.resolve(__dirname, '..');
const START_TIMEOUT_MS = 120_000;

/** The compiled API in its own process, as in production, with the probe loaded into it. */
export class ApiServer {
  private constructor(
    private readonly child: ChildProcess,
    readonly port: number,
  ) {}

  /** `build` is the folder with the compiled API, so two versions can be compared. */
  static async start(
    port: number,
    build: string,
    overrides: Record<string, string> = {},
  ): Promise<ApiServer> {
    const entry = path.resolve(root, build, 'server.js');
    if (!existsSync(entry)) throw new Error(`${entry} is missing. Run \`npm run build\` first`);

    const child = spawn(process.execPath, ['--require', path.join(__dirname, 'probe.cjs'), entry], {
      cwd: root,
      env: {
        ...process.env,
        ...apiEnvironment,
        PORT: String(port),
        MONGODB_URI: databaseUri(),
        ...overrides,
      },
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    });
    const server = new ApiServer(child, port);
    try {
      await server.waitUntilReady();
    } catch (error) {
      child.kill();
      throw error;
    }
    return server;
  }

  private async waitUntilReady(): Promise<void> {
    const deadline = Date.now() + START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (this.child.exitCode !== null) throw new Error('The API stopped while starting');
      const isReady = await fetch(`http://127.0.0.1:${this.port}/ready`).then(
        (response) => response.ok,
        () => false,
      );
      if (isReady) return;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error(`The API was not ready within ${START_TIMEOUT_MS / 1000} s`);
  }

  async resetStats(): Promise<void> {
    await this.ask('reset');
  }

  async stats(): Promise<ProcessStats> {
    return (await this.ask('report')) as ProcessStats;
  }

  private async ask(message: 'reset' | 'report'): Promise<unknown> {
    const answer = once(this.child, 'message');
    this.child.send(message);
    const [reply] = await answer;
    return reply;
  }

  async stop(): Promise<void> {
    if (this.child.exitCode !== null) return;
    const stopped = once(this.child, 'exit');
    this.child.kill('SIGTERM');
    await stopped;
  }
}
