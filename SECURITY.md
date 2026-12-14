# Reporting security issues

Contact the repository maintainer privately. Include the affected version, the affected endpoint or component, and a short description of the impact. Leave customer data, passwords, and tokens out of reports.

## Deployment checklist

- Set a unique, randomly generated JWT secret for each deployment. Keep Stripe, SMTP, and database credentials in the host's secret store.
- Run the API with production settings behind TLS. Keep MongoDB and Redis on a private network. Orders and Stripe webhook processing require a MongoDB replica set.
- Configure Stripe to deliver signed events to `/api/v1/payments/webhook`. Keep test and live Stripe credentials in separate deployments.
- Configure SMTP and the frontend reset URL before enabling account recovery.
- Take automated MongoDB backups. Periodically verify restoration into a separate environment and reconcile payment and refund records with the payment provider.
