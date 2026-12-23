import { JobWorker } from '../../../src/application/jobs/JobWorker';
import { JOB_TYPES, PermanentJobError } from '../../../src/application/jobs/jobTypes';
import { InMemoryJobStore } from '../../../src/infrastructure/jobs/InMemoryJobStore';
import { JobStatus } from '../../../src/domain/entities/Job';

describe('JobWorker', () => {
  let store: InMemoryJobStore;
  let clock: Date;
  let worker: JobWorker;

  const advance = (ms: number) => {
    clock = new Date(clock.getTime() + ms);
  };

  beforeEach(() => {
    store = new InMemoryJobStore();
    // Jobs are enqueued with the real time, so the test clock starts just after it.
    clock = new Date(Date.now() + 1_000);
    worker = new JobWorker(store, {
      baseBackoffMs: 1_000,
      maxBackoffMs: 10_000,
      leaseMs: 30_000,
      now: () => clock,
    });
  });

  afterEach(async () => {
    await worker.stop();
  });

  it('runs a due job and clears its payload once done', async () => {
    const handler = jest.fn().mockResolvedValue(undefined);
    worker.register(JOB_TYPES.PASSWORD_RESET_EMAIL, handler);
    await store.enqueue(JOB_TYPES.PASSWORD_RESET_EMAIL, { email: 'a@b.c', resetToken: 'secret' });
    advance(1);

    expect(await worker.drain()).toBe(1);
    expect(handler).toHaveBeenCalledWith({ email: 'a@b.c', resetToken: 'secret' });

    const [job] = store.all();
    expect(job.status).toBe(JobStatus.COMPLETED);
    expect(job.payload).toEqual({});
    expect(job.completedAt).toBeInstanceOf(Date);
  });

  it('retries a failed job with exponential backoff', async () => {
    const handler = jest
      .fn()
      .mockRejectedValueOnce(new Error('SMTP down'))
      .mockRejectedValueOnce(new Error('SMTP down'))
      .mockResolvedValue(undefined);
    worker.register(JOB_TYPES.WELCOME_EMAIL, handler);
    await store.enqueue(JOB_TYPES.WELCOME_EMAIL, { userId: 'u1' });

    await worker.drain();
    let [job] = store.all();
    expect(job.status).toBe(JobStatus.PENDING);
    expect(job.lastError).toBe('SMTP down');
    expect(job.runAt.getTime() - clock.getTime()).toBe(1_000);

    // Not due yet: nothing runs.
    expect(await worker.drain()).toBe(0);

    advance(1_000);
    await worker.drain();
    [job] = store.all();
    expect(job.runAt.getTime() - clock.getTime()).toBe(2_000);

    advance(2_000);
    await worker.drain();
    [job] = store.all();
    expect(job.status).toBe(JobStatus.COMPLETED);
    expect(handler).toHaveBeenCalledTimes(3);
  });

  it('caps the backoff delay', () => {
    expect(worker.backoffFor(1)).toBe(1_000);
    expect(worker.backoffFor(3)).toBe(4_000);
    expect(worker.backoffFor(10)).toBe(10_000);
  });

  it('marks a job dead after its last allowed attempt', async () => {
    worker.register(JOB_TYPES.WELCOME_EMAIL, jest.fn().mockRejectedValue(new Error('boom')));
    await store.enqueue(JOB_TYPES.WELCOME_EMAIL, { userId: 'u1' }, { maxAttempts: 2 });

    await worker.drain();
    advance(1_000);
    await worker.drain();

    const [job] = store.all();
    expect(job.status).toBe(JobStatus.DEAD);
    expect(job.attempts).toBe(2);
    expect(await store.stats()).toEqual({ pending: 0, processing: 0, completed: 0, dead: 1 });
  });

  it('does not retry a permanent failure', async () => {
    const handler = jest.fn().mockRejectedValue(new PermanentJobError('order deleted'));
    worker.register(JOB_TYPES.ORDER_CONFIRMATION_EMAIL, handler);
    await store.enqueue(JOB_TYPES.ORDER_CONFIRMATION_EMAIL, { orderId: 'o1' });

    await worker.drain();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(store.all()[0].status).toBe(JobStatus.DEAD);
  });

  it('marks a job with no registered handler dead', async () => {
    await store.enqueue('unknown.job', {});
    await worker.drain();
    expect(store.all()[0]).toMatchObject({
      status: JobStatus.DEAD,
      lastError: "No handler for job type 'unknown.job'",
    });
  });

  it('picks up a job whose worker crashed once the lease runs out', async () => {
    await store.enqueue(JOB_TYPES.WELCOME_EMAIL, { userId: 'u1' });
    // Another worker claimed it and died.
    await store.claimNext(clock, 30_000);

    const handler = jest.fn().mockResolvedValue(undefined);
    worker.register(JOB_TYPES.WELCOME_EMAIL, handler);
    expect(await worker.drain()).toBe(0);

    advance(30_000);
    expect(await worker.drain()).toBe(1);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(store.all()[0].attempts).toBe(2);
  });

  it('leaves a job alone that another worker took over', async () => {
    await store.enqueue(JOB_TYPES.WELCOME_EMAIL, { userId: 'u1' });
    const other = new JobWorker(store, { now: () => clock });
    other.register(JOB_TYPES.WELCOME_EMAIL, async () => undefined);
    // The send hangs until the lease is over, and only then reports an error.
    worker.register(JOB_TYPES.WELCOME_EMAIL, async () => {
      advance(30_000);
      expect(await other.drain()).toBe(1);
      throw new Error('SMTP timeout');
    });

    await worker.drain();

    expect(store.all()[0]).toMatchObject({ status: JobStatus.COMPLETED, lastError: null });
  });

  it('lets an admin replay a dead job', async () => {
    worker.register(JOB_TYPES.WELCOME_EMAIL, jest.fn().mockRejectedValue(new Error('x')));
    const job = await store.enqueue(JOB_TYPES.WELCOME_EMAIL, { userId: 'u1' }, { maxAttempts: 1 });
    await worker.drain();
    expect(await store.listDead(10)).toHaveLength(1);

    const replayed = await store.retry(job.id);
    expect(replayed).toMatchObject({ status: JobStatus.PENDING, attempts: 0 });
    expect(await store.retry('missing')).toBeNull();
  });

  it('ignores a second enqueue with the same dedupe key', async () => {
    const first = await store.enqueue('x', { a: 1 }, { dedupeKey: 'k' });
    const second = await store.enqueue('x', { a: 2 }, { dedupeKey: 'k' });
    expect(second.id).toBe(first.id);
    expect(store.all()).toHaveLength(1);
  });

  it('processes jobs from the polling loop and stops cleanly', async () => {
    const realWorker = new JobWorker(store, { pollIntervalMs: 5 });
    const done = new Promise<void>((resolve) => {
      realWorker.register(JOB_TYPES.WELCOME_EMAIL, async () => resolve());
    });
    await store.enqueue(JOB_TYPES.WELCOME_EMAIL, { userId: 'u1' });

    realWorker.start();
    expect(realWorker.isRunning).toBe(true);
    await done;
    await realWorker.stop();
    expect(realWorker.isRunning).toBe(false);
  });
});
