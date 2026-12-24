# Performance

How fast the API is on a realistic amount of data, how to measure it again, what limits it, and what to watch in production.

## Measure it yourself

You need a MongoDB replica set. The name of the database must start with `shopnex_loadtest`: seeding deletes it first.

```bash
export LOADTEST_MONGODB_URI='mongodb://127.0.0.1:27017/shopnex_loadtest?replicaSet=rs0'
npm run build
npm run loadtest:seed                                   # 50,000 products, 100,000 orders
npm run loadtest                                        # every scenario
npm run loadtest -- --scenarios browse,checkout --visitors 64 --seconds 30 --out after.json
npm run loadtest:queries                                # every query each endpoint runs, with its plan
```

`--build <folder>` measures another compiled version, to compare two versions on the same data.

Each simulated visitor sends the next request as soon as the last one is answered, over HTTP, to the compiled API in its own process. Requests are the same in every run. The test blanks all mail, payment and upload credentials, raises the rate limits, and checks at the end that the units taken from stock match the units ordered.

## Results

Measured on 24 December 2026 with `npm run loadtest -- --seconds 8`: 32 visitors (2 for the admin pages), one API process with 10 database connections and no Redis. API, MongoDB 7.0.14 and the test client shared one laptop (Intel i5-12450H, 12 threads, 16 GB, Windows 11, Node.js 24.12) that also ran other work. Read the numbers as a comparison, not as what a server reaches. "Before" is commit `50aabd8`. No request failed in either run.

**How far to trust this.** The tables are one run per version, base first. A second pair and the start of a third were made while the machine was busy: before the third, file synchronisation and other test suites already used about 40% of the processor. They do not confirm the tables: product lists were faster in both, but product pages, carts and checkouts were slower with the new version, at a fraction of the usual processor use. Both versions varied by up to ten times between runs. Treat the size of each gain as open until both versions are measured in turns on a quiet machine. The number of index keys and documents a query reads does not depend on load, and `npm run loadtest:queries` shows it.

**A later comparison in turns.** With nothing else running, versions took turns on the same data, three
rounds of 4 to 5 seconds each. Averages, with 32 visitors:

| Compared | Product pages/s | Orders/s |
| -------- | --------------- | -------- |
| Before the performance and checkout work | 265 | 93 |
| With both | 294 | 68 |

The slower orders come from the checkout protections, not from the performance work: a version with only
those protections placed about 61 orders per second in a second comparison, and this version about 70.
Correct orders were worth more here than faster ones. The table below is the earlier, less reliable run.

| Scenario   | Request            | Requests/s   | p50 ms          | p95 ms          | p99 ms          |
| ---------- | ------------------ | ------------ | --------------- | --------------- | --------------- |
| browse     | list               | 30.8 → 74.6  | 575.1 → 183.3   | 750.9 → 337.4   | 857.6 → 445.5   |
|            | list in category   | 30.8 → 74.6  | 449.5 → 199     | 623.8 → 351.9   | 686 → 442.4     |
| deep-pages | deep page          | 32.3 → 59.6  | 974.5 → 524.4   | 1107.1 → 680.4  | 1178.6 → 741.7  |
| search     | search             | 7 → 6.6      | 4019.7 → 3867.8 | 5512.6 → 5772.2 | 5946.2 → 6459.4 |
| product    | product            | 65.5 → 108.5 | 167.1 → 98.2    | 294.9 → 163.3   | 354.3 → 196.6   |
|            | product reviews    | 65.5 → 108.5 | 284.7 → 183     | 498.2 → 287.2   | 684.9 → 338.5   |
| cart       | add to cart        | 32.4 → 43.1  | 419.9 → 316.5   | 587.5 → 389.7   | 710 → 430.7     |
|            | view cart          | 32.4 → 43.1  | 184.9 → 140.5   | 280.5 → 192.2   | 328.3 → 284.7   |
|            | remove from cart   | 32.4 → 43.1  | 339.5 → 268.1   | 480.3 → 360.7   | 545 → 417.2     |
| checkout   | checkout           | 30.2 → 53.5  | 993 → 583       | 1285.7 → 675.9  | 1961.3 → 994.8  |
| flash-sale | checkout           | 9.8 → 28     | 2133 → 1119     | 9100.7 → 1322   | 9799.6 → 1336.5 |
| sign-in    | product            | 13.7 → 89.8  | 491.4 → 85.8    | 1343.9 → 150.2  | 1383.2 → 283.1  |
|            | product reviews    | 13.7 → 89.8  | 1077.3 → 160.5  | 2260.7 → 620    | 3215.6 → 873.4  |
|            | sign in            | 1.1 → 3.8    | 3920.5 → 995.9  | 4042.5 → 1336   | 4042.5 → 1386.2 |
| admin      | admin overview     | 0.7 → 4.6    | 385.5 → 5.7     | 528.1 → 7.2     | 528.1 → 7.3     |
|            | admin sales        | 0.7 → 4.6    | 59.6 → 47.8     | 70 → 62         | 70 → 83.7       |
|            | admin top products | 0.7 → 4.6    | 2069.6 → 5.6    | 2288.1 → 15.4   | 2288.1 → 16.2   |
|            | admin order status | 0.7 → 4.6    | 208.9 → 201.4   | 276 → 273       | 276 → 297.3     |
|            | admin orders       | 0.7 → 4.6    | 16.9 → 15.4     | 21.1 → 22.5     | 21.1 → 24.5     |
|            | admin reviews      | 0.7 → 4.6    | 42.4 → 18.1     | 46.3 → 23.1     | 46.3 → 23.8     |
|            | admin users        | 0.7 → 4.6    | 24.5 → 16.4     | 30.1 → 21       | 30.1 → 24.5     |
|            | admin low stock    | 0.7 → 4.6    | 197.7 → 74.8    | 228.5 → 95      | 228.5 → 95.4    |
|            | admin job stats    | 0.7 → 4.6    | 45.5 → 36.1     | 55.4 → 45.1     | 55.4 → 48.4     |
| mixed      | product            | 16.9 → 20.5  | 181.8 → 137.7   | 402.2 → 274.2   | 476.1 → 417.4   |
|            | list               | 15.9 → 19.6  | 367.7 → 219.3   | 482.8 → 332.1   | 528.7 → 489.3   |
|            | product reviews    | 16.9 → 20.5  | 323.3 → 251.6   | 722.2 → 578.7   | 927.4 → 740     |
|            | list in category   | 15.9 → 19.6  | 271.9 → 241.1   | 386.5 → 348.1   | 532.2 → 395.8   |
|            | add to cart        | 2.3 → 2.5    | 749.9 → 620.5   | 1497.3 → 1260   | 1624.6 → 1452.3 |
|            | view cart          | 2.3 → 2.5    | 281.3 → 257.9   | 460.7 → 570.2   | 598.8 → 688.4   |
|            | search             | 3.4 → 4      | 1436.3 → 1485.8 | 1842.3 → 1858   | 1973 → 1920.9   |
|            | remove from cart   | 2.3 → 2.5    | 404.8 → 441.8   | 875.6 → 867.2   | 1528.7 → 1039.4 |
|            | checkout           | 0.8 → 0.9    | 1908.1 → 1797.5 | 2714.6 → 2533   | 2714.6 → 2533   |

| Scenario                                                                                                                  | Event loop p50 ms | p99 ms        | CPU %     | Peak memory MB |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------------- | --------- | -------------- |
| browse                                                                                                                    | 80.8 → 43.8       | 184.2 → 143.7 | 103 → 115 | 308 → 350      |
| deep-pages                                                                                                                | 15 → 15           | 28.1 → 28.1   | 43 → 49   | 351 → 390      |
| search                                                                                                                    | 15.6 → 15.6       | 48.8 → 38.4   | 17 → 14   | 167 → 346      |
| product                                                                                                                   | 103.7 → 34        | 195 → 88.7    | 95 → 105  | 290 → 278      |
| cart                                                                                                                      | 56.3 → 27.9       | 174.6 → 73.2  | 105 → 105 | 327 → 343      |
| checkout                                                                                                                  | 74.7 → 24         | 166.7 → 61.2  | 99 → 106  | 330 → 372      |
| flash-sale                                                                                                                | 18.6 → 11.9       | 48.8 → 21.8   | 98 → 100  | 343 → 367      |
| sign-in                                                                                                                   | 418.6 → 32.8      | 893.4 → 102.2 | 97 → 352  | 348 → 387      |
| admin                                                                                                                     | 15.8 → 15.1       | 22.5 → 23     | 8 → 30    | 351 → 365      |
| mixed                                                                                                                     | 16 → 15.9         | 93.5 → 73.4   | 80 → 70   | 352 → 388      |
| The sign-in row uses more than one CPU core on purpose: passwords are now hashed next to the event loop instead of on it. |

### What changed

| Problem found                                                                               | Change                                  | Effect                                                          |
| ------------------------------------------------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------- |
| Every product and variant became a Mongoose document and then plain data again              | Product reads return plain data         | Product page 65 → 108 requests/s                                |
| An unfiltered product list read 21 index keys for the page and 46,545 to count all products | Visitors share one total for 30 seconds | Product list 31 → 75 requests/s, together with the change above |
| Buyers of one product made each other's transactions start again                            | They take turns inside an instance      | p95 of a flash sale 9.1 → 1.3 s                                 |
| Password hashing blocked every request                                                      | Native `bcrypt` on the thread pool      | Median event-loop delay during sign-ins 419 → 33 ms             |
| Top products and revenue read every paid order on each view                                 | Admins share the result for 60 seconds  | 2.1 s → 6 ms, except for one view a minute                      |
| Admin lists and the list by name sorted up to 50,000 documents in memory                    | Indexes in the order of the lists       | Products by name 386 → 2 ms, one request at a time              |
| Every update printed a deprecation warning                                                  | The option Mongoose asks for            | Two fewer log lines per write                                   |
| Requests that found a cached value missing all loaded it                                    | They share one load                     | One count instead of one per waiting request                    |
| A Redis that accepts commands but never answers held up requests without limit              | Commands give up after 250 ms           | The API continues with the database                             |

### Checked and left alone

- Order, cart, review and category queries use an index and return only the page asked for.
- The job worker claims a job through an index, and MongoDB removes finished jobs after a week.
- Read in the code, not measured: shutdown stops new connections, finishes running requests and jobs, then closes the database, within 10 seconds.

## Known limits

- **Search reads every product.** It finds any part of a word, which no ordinary index supports: about 0.4 seconds for one search on 50,000 products, and 4 seconds when 32 visitors search at once. Searches also occupy the database connections that other requests need. A larger catalogue needs MongoDB Atlas Search or a text index, which finds whole words only.
- **Late pages are slower than early ones.** Page 2,000 of the product list still skips 40,000 index entries.
- **Low stock lists compare two fields of each product,** so they read every product: about 0.1 seconds on 50,000.
- **Turns are taken inside one instance.** Orders for the same product on different instances still conflict and are retried by MongoDB. That is safe, only slower.
- **One process uses about one CPU core,** apart from password hashing. Run one instance per core and put a load balancer in front.

## Settings

- `MONGODB_MAX_POOL_SIZE` (default 10): database connections per instance. On the test laptop 40 connections instead of 10 gave 11% more product lists and 6% more checkouts per second in one run each, which is within what other work on the machine can cause. Instances times this number must stay below the connection limit of the database. A request that waits 10 seconds for a connection gets a 503 with the code `SERVICE_BUSY`.
- `UV_THREADPOOL_SIZE` (Node.js, default 4): threads for password hashing and compression. Raise it to the number of cores if many people sign in at once.

New indexes are built when the API starts. On a large live database, build them beforehand at a quiet time. `reviews.status_1` is no longer used and can be dropped.

## Metrics

`GET /metrics` answers in the Prometheus format once `METRICS_TOKEN` is set (at least 16 characters). Without it the endpoint does not exist. Prometheus sends the token like this:

```yaml
scrape_configs:
  - job_name: shopnex
    authorization:
      credentials_file: /etc/prometheus/shopnex-token
    static_configs:
      - targets: ['shopnex-api:3000']
```

Scrape each instance directly, not through the load balancer.

| Metric                                                                                                                 | Meaning                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `http_requests_total{method,route,status}`                                                                             | Requests by route pattern. Status 499: the client left before the answer                 |
| `http_request_duration_seconds{method,route}`                                                                          | Duration histogram                                                                       |
| `nodejs_eventloop_lag_p99_seconds`                                                                                     | How long requests wait for the process itself                                            |
| `process_resident_memory_bytes`, `nodejs_heap_size_used_bytes`                                                         | Memory                                                                                   |
| `mongodb_pool_connections_in_use`, `mongodb_pool_max_connections`, `mongodb_pool_waiting`, `mongodb_pool_wait_seconds` | Database connections                                                                     |
| `mongodb_transaction_retries_total`                                                                                    | Transactions that started again                                                          |
| `cache_reads_total{result}`                                                                                            | `hit`, `miss`, or `error` when Redis did not answer                                      |
| `job_queue_jobs{status}`, `job_queue_oldest_due_seconds{queue}`                                                        | Unfinished background jobs. All instances report the same queue, so use `max`, not `sum` |
| `checkouts_total{result}`                                                                                              | `placed`, `rejected` (such as too little stock) or `failed`                              |

Labels hold route patterns and fixed words, never ids, addresses or search terms.

### Suggested alerts

The thresholds are starting points. Adjust them to your traffic.

```yaml
groups:
  - name: shopnex
    rules:
      - alert: ErrorRate
        expr: sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m])) > 0.02
        for: 5m
      - alert: CheckoutsFail
        expr: sum(increase(checkouts_total{result="failed"}[10m])) > 3
      - alert: SlowRequests
        expr: histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m]))) > 1
        for: 10m
      - alert: EventLoopBlocked
        expr: nodejs_eventloop_lag_p99_seconds > 0.25
        for: 5m
      - alert: DatabaseConnectionsExhausted
        expr: mongodb_pool_waiting > 0
        for: 2m
      - alert: BackgroundJobsLate
        expr: max(job_queue_oldest_due_seconds) > 300
        for: 5m
      - alert: BackgroundJobsDead
        expr: max(job_queue_jobs{status="dead"}) > 0
      - alert: RedisNotAnswering
        expr: sum(rate(cache_reads_total{result="error"}[5m])) > 0
        for: 5m
```
