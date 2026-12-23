/**
 * Every background job the API knows about, with its payload shape.
 * Payloads carry ids rather than copies of data, so the handler always works
 * from the current record when it runs. Never put a secret in one: the handler
 * creates link tokens itself, so they exist only in the email.
 */
export const JOB_TYPES = {
  WELCOME_EMAIL: 'email.welcome',
  ORDER_CONFIRMATION_EMAIL: 'email.order-confirmation',
  ORDER_STATUS_EMAIL: 'email.order-status',
  PASSWORD_RESET_EMAIL: 'email.password-reset',
  EMAIL_VERIFICATION_EMAIL: 'email.verification',
  RETURN_STATUS_EMAIL: 'email.return-status',
} as const;

export type JobType = (typeof JOB_TYPES)[keyof typeof JOB_TYPES];

export interface JobPayloads {
  [JOB_TYPES.WELCOME_EMAIL]: { userId: string };
  [JOB_TYPES.ORDER_CONFIRMATION_EMAIL]: { orderId: string };
  [JOB_TYPES.ORDER_STATUS_EMAIL]: { orderId: string; status: string };
  [JOB_TYPES.PASSWORD_RESET_EMAIL]: { email: string };
  [JOB_TYPES.EMAIL_VERIFICATION_EMAIL]: { userId: string };
  [JOB_TYPES.RETURN_STATUS_EMAIL]: { returnId: string; status: string };
}

export type JobHandler<T extends JobType = JobType> = (payload: JobPayloads[T]) => Promise<void>;

/**
 * Thrown by a handler when retrying can never succeed (for example the order
 * was deleted). The worker marks the job DEAD at once instead of retrying.
 */
export class PermanentJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentJobError';
  }
}
