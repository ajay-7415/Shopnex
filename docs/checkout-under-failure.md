# Checkout under failure

An order touches five things that can fail separately: stock, a coupon, a payment at Stripe, the
order itself and an email. This note lists what can go wrong, the protection against each case, and
how to check that the protections work.

## The basic design

- **One transaction per step.** Stock, coupon use, cart, order and the email job change together in
  one MongoDB transaction, or not at all. MongoDB may run a transaction several times, so nothing in
  it may have an effect that cannot be repeated safely.
- **Stripe is not part of the transaction.** Every call that changes something carries an
  idempotency key, and the key is derived from what is being done, not from the attempt.
- **Emails are jobs.** The job is saved with the change it reports, under a unique key.

## Failure cases and protections

| What happens                                              | Without protection                          | Protection                                                                                                                                                 |
| --------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Many customers buy the last item                          | Stock is sold twice                         | Read and write in one transaction. The later one conflicts, runs again and sees the new stock                                                              |
| The process dies between two writes                       | Stock is gone, but there is no order        | The transaction rolls back                                                                                                                                 |
| Two requests for one order only read the same data        | Both succeed, for example two full returns  | Checkout and return requests also write the order (`checkoutRevision`), so that they conflict                                                              |
| The answer to a new checkout is lost                      | A second payable session                    | The key repeats the first session. If the new request differs, for example from another device, the session is looked up in Stripe and continued           |
| A customer pays while the order is cancelled              | Money for a cancelled order                 | Cancelling first expires the session. If Stripe refuses because it was paid, the order stays                                                               |
| The answer to a refund is lost                            | The refund is made twice, or never recorded | The key is also saved in the refund's metadata. A retry first looks for that refund, which works even after Stripe forgets the key or a webhook was faster |
| A webhook arrives twice                                   | Work is done twice                          | The event id is saved in the same transaction as its effect                                                                                                |
| A refund is reported before its payment                   | The refund is forgotten                     | The webhook answers 503, and Stripe sends it again later                                                                                                   |
| A webhook never arrives                                   | A paid order stays unpaid                   | Reconciliation reports it                                                                                                                                  |
| A job worker stalls, and another one takes over           | The late worker undoes the finished job     | A worker can only finish the attempt that it claimed                                                                                                       |
| The process dies after sending an email, before noting it | The email is sent again                     | None. Mail servers offer no idempotency key. Each email is _queued_ once                                                                                   |

## Reconciliation

`PAYMENT_RECONCILIATION_INTERVAL_MINUTES` turns on a job that compares the checkouts of the last
`PAYMENT_RECONCILIATION_LOOKBACK_HOURS` with Stripe. Admins read the result at
`GET /api/v1/payment-reconciliation` and compare another period of up to 7 days with
`POST /api/v1/payment-reconciliation/runs`.

- It only reads orders, payments and Stripe. Whether to refund or correct something is for a person
  to decide, because the same mismatch can have different causes.
- A mismatch is identified by its type and session, so repeated runs report it once. A later run
  closes it when it is gone, even if it is older than the period.
- Changes of the last 15 minutes are left out, because their webhook may still be on its way.
- Several instances share the work: the first one to claim a time slot does the run.
- It makes one request at a time and waits longer after each refusal, so that customers who are
  paying keep the rate limit.
- It covers payments made through this shop's checkout. Other payments in the same Stripe account are
  ignored. If a test and a live shop share an account, each will report the other's orders as missing.

To act on a report, resend the event from the Stripe dashboard if the shop missed it. Refund
`PAID_ORDER_CANCELLED` and `DUPLICATE_PAYMENT` through the dashboard or the refund endpoint.

## Proving it: the simulation

`tests/simulation` runs the real services and repositories on a real replica set. Only Stripe and the
mail server are fake. The fake Stripe sits behind the real SDK, keeps its own ledger and honours
idempotency keys.

Eight customers, two staff members, two webhook deliveries, two job workers and the expiry job work in
one small shop. They stop before every database and Stripe call, and a seeded scheduler decides who
moves next. Everyone acts as if on a server of their own: buyers of one product do not take turns, so
only the database keeps them apart. The clock is simulated as well, so a seed always replays the same run. At any stop the
seed can also inject a fault:

- a crash, including before and after a commit and before and after a Stripe call;
- a transient transaction error;
- a Stripe request that never arrives, is refused for coming too fast, or succeeds without an answer;
- a webhook that is late, repeated, out of order or never delivered;
- a job whose lease runs out while its worker still runs.

When the shop closes, `invariants.ts` compares the database with Stripe's ledger: stock and coupons
add up, nobody is charged twice, every payment belongs to a live order or was given back, refunds are
exactly those that were asked for, statuses agree, and every change has exactly one email. Orders whose
webhook was lost must be exactly those that reconciliation reports. After the webhooks are sent again,
nothing may be left to report.

A checker that never fails proves nothing. The test suite therefore corrupts the data once for each of
these rules, and removes three protections one at a time (rollback, idempotency keys, and the write that
makes requests conflict). Each must be noticed.

### Run it

Set `SHOPNEX_TEST_MONGODB_URI` to a local replica set.

```bash
# The short version, which CI runs with the other tests
npx jest checkout-simulation --coverage=false

# The long version. Stop it at any time; the same command continues
npm run simulate:checkout -- --orders 100000 --seed my-run --workers 3

# One shop again, with the seed printed next to a problem
npm run simulate:checkout -- --replay "my-run/17"
```

Totals are counted from the finished shops in the progress file. A change to `src` or to the
simulation starts a new count.

### Results

On 24 December 2026, on one Windows laptop with a local single-member MongoDB 7.0 replica set, with
seed `final` and 100 orders per shop:

- **54,518 orders** in 533 shops ran, not the full 100,000: 29,572 payments, 7,668 refunds, 2,959
  returns and 5,886 lost webhooks.
- 473 shops kept every rule. The other 60 reported a false alarm by reconciliation. The cause was the
  simulation, not the shop: it confused the lost webhooks of free orders with each other.
- With that corrected, all 60 replayed identically and kept every rule. So did the first 130 shops
  (13,303 orders), run again from the start. The remaining shops were not run again.

Before the checkout fixes, 31 of 38 smaller shops (40 orders each) broke a rule in an early version of
this simulation.

### What it does not show

- MongoDB runs as a single member with `w: 1`, so failovers and lost disk writes are not covered.
- The fake Stripe follows the documented behaviour. It was not compared with the real service.
- Interleavings are sampled, not exhausted. A clean run lowers the chance of a bug but does not
  exclude one.
