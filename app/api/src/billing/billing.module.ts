import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { WebhookService } from './webhook.service.js';

@Module({
  controllers: [BillingController],
  providers: [BillingService, WebhookService],
})
export class BillingModule {}
