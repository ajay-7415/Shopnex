# Security

## Reporting a problem

Contact the repository maintainer privately, and do not open a public issue. Include the affected version or commit, the endpoint or component, the steps to reproduce it and the impact. Leave customer data, passwords and tokens out of the report. Test only against your own installation.

## Threat model

**What is protected:** customer accounts and personal data, order and payment records, prices and stock, and the staff functions.

**Who is assumed to attack:** anonymous visitors, signed-in customers going after other customers or cheaper orders, holders of a stolen token or an old email, forged Stripe events, and staff exceeding their role.

**What is trusted:** the server, MongoDB, Redis, Stripe, Cloudinary and the mail provider. Admins are trusted with shop data and with each other's accounts; only super admins can change super admins.

| Threat | Protection | Proven by |
| --- | --- | --- |
| Reaching a route or record that is not yours | Role and active state are read from the database on every request, never from the token. Owner checks cover each customer record. | `accessControl.test.ts` checks every registered route with six kinds of callers and fails for a route without a declared policy. `ownership.mongodb.test.ts` checks that another customer cannot read or change a record. |
| Stolen tokens | Refresh tokens work once and are stored as hashes. Reuse signs out every device. Signing out, a password change or deactivation stops the affected access tokens at once. | `authentication.mongodb.test.ts` |
| Password guessing | bcrypt with cost 12, a limit per IP address, and a pause per account (see below). | `loginAttempts.mongodb.test.ts`, `rateLimiter.test.ts` |
| Getting around rate limits by reaching several API processes | All processes count together in Redis. If Redis is down or slow, each goes on with its own count, so a limit is never off. | `sharedRateLimit.test.ts`, `rateLimit.redis.test.ts` |
| Finding out who has an account | Login and password reset give the same answer, after the same work, for known and unknown emails. | `AuthService.test.ts` |
| Stolen email links | Links work once and expire. Only a hash is stored, and the job queue holds no token. | `authentication.mongodb.test.ts` |
| Query injection, extra fields, oversized input | Zod accepts only declared fields and types. Query operators are stripped. Body size, nesting, page size, cart and address book are limited. | `sanitize.test.ts` and the endpoint tests |
| Paying less, or not at all | Prices, stock and coupons are read again inside the order transaction. Payment state changes only through signed Stripe events, each counted once. | `money.mongodb.test.ts`, `orders.mongodb.test.ts` |
| Hostile uploads | Admins only, into the product and category folders. Images only, checked by their bytes, at most 5 MB, stored under random names. | `uploads.test.ts` |
| Phishing through checkout | Stripe returns shoppers only to `FRONTEND_URL`, `APP_URL` or an origin in `CORS_ORIGIN`. | `payments.test.ts` |
| Staff misuse | Every successful staff change is recorded with a redacted copy of the request. The API cannot edit or delete entries. | `audit.test.ts` |

## Pausing sign-in

Failed sign-ins are counted for each account and client network: 5 failures pause that network for 15 minutes. So a stranger who guesses pauses only their own network, and the customer can still sign in.

Someone with many networks could guess 5 times from each, so all networks together get 50 failures before the whole account pauses for 15 minutes. That is the trade-off: spread over at least ten networks, an attacker gets 50 guesses instead of 5, and can still keep a customer out for a while. A lower limit would make that cheaper, and a higher one would allow more guesses. A password reset ends every pause.

An attempt is counted before the password is checked, so parallel guesses cannot exceed the limit. Emails without an account are counted the same way and get the same answer. Customers who share a network with an attacker, such as an office, share the 5 attempts for their account.

## Containers

In the image, the application files belong to root and the API runs as `node`. Compose also gives the API a read-only filesystem with a temporary `/tmp`, no Linux capabilities and no way to gain privileges. The Compose smoke test in CI starts exactly this setup.

## Known limits

- Registration says when an email is already in use.
- Without Redis (`REDIS_HOST` unset or local), rate limits are counted per process. Flushing the cache also clears the shared counts.
- Access tokens issued before device sessions existed have no session, so they last until they expire.
- An audit entry is written after the change. If that write fails, the change stays and the failure is logged.

## Deployment checklist

- Set a unique, randomly generated JWT secret for each deployment. Keep Stripe, SMTP, and database credentials in the host's secret store.
- Run the API with production settings behind TLS. Keep MongoDB and Redis on a private network. Orders and Stripe webhook processing require a MongoDB replica set.
- Set `TRUST_PROXY=true` only behind exactly one proxy that sets `X-Forwarded-For`. Otherwise clients could choose the address that rate limits and sign-in pauses count. Behind a proxy without this setting, all clients count as one network.
- Configure Stripe to deliver signed events to `/api/v1/payments/webhook`. Keep test and live Stripe credentials in separate deployments.
- Configure SMTP and the frontend reset URL before enabling account recovery.
- Take automated MongoDB backups. Periodically verify restoration into a separate environment and reconcile payment and refund records with the payment provider.
