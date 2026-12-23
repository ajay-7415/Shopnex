/**
 * Preloaded into the API process by run.ts. Reports what only the process itself can
 * see, so the same measurements work on any version of the API.
 */
const { monitorEventLoopDelay } = require('node:perf_hooks');

const eventLoop = monitorEventLoopDelay({ resolution: 10 });
eventLoop.enable();

let cpuStart = process.cpuUsage();
let wallStart = process.hrtime.bigint();
let peakRss = 0;

setInterval(() => {
  peakRss = Math.max(peakRss, process.memoryUsage.rss());
}, 250).unref();

const toMs = (nanoseconds) => Number((nanoseconds / 1e6).toFixed(1));
const toMb = (bytes) => Math.round(bytes / 1024 / 1024);

process.on('message', (message) => {
  if (message === 'reset') {
    eventLoop.reset();
    cpuStart = process.cpuUsage();
    wallStart = process.hrtime.bigint();
    peakRss = process.memoryUsage.rss();
    process.send('ready');
    return;
  }
  const { user, system } = process.cpuUsage(cpuStart);
  const wallMicros = Number(process.hrtime.bigint() - wallStart) / 1000;
  process.send({
    eventLoopP50Ms: toMs(eventLoop.percentile(50)),
    eventLoopP99Ms: toMs(eventLoop.percentile(99)),
    eventLoopMaxMs: toMs(eventLoop.max),
    cpuPercent: Math.round(((user + system) / wallMicros) * 100),
    heapUsedMb: toMb(process.memoryUsage().heapUsed),
    peakRssMb: toMb(peakRss),
  });
});
// The channel to the load test must not keep a stopping server alive.
process.channel?.unref();
