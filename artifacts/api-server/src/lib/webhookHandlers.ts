export class WebhookHandlers {
  static async processWebhook(_payload: Buffer, _signature: string): Promise<void> {
    throw new Error("Stripe webhook handler removed. Payment processing is handled via Binance Pay.");
  }
}
