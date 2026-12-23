import Stripe from 'stripe';
import { injectable } from 'tsyringe';
import { env } from '../../config/env';
import { AppError } from '../../shared/errors';

/** The one Stripe client of the process, so every request reuses its connections. */
@injectable()
export class StripeConnection {
  private stripe?: Stripe;

  client(): Stripe {
    if (!env.STRIPE_SECRET_KEY) {
      throw new AppError('Stripe is not configured', 503, 'STRIPE_UNAVAILABLE');
    }
    this.stripe ??= new Stripe(env.STRIPE_SECRET_KEY, { timeout: 8000, maxNetworkRetries: 1 });
    return this.stripe;
  }
}
