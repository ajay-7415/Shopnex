export interface IWebhookReceiptStore {
  processOnce(eventId: string, operation: () => Promise<void>): Promise<void>;
}
