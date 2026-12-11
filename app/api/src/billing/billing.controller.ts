import { BadRequestException, Body, Controller, Headers, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { IsIn } from 'class-validator';
import type Stripe from 'stripe';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator.js';
import { Public } from '../auth/public.decorator.js';
import type { Env } from '../config/env.js';
import { BillingService } from './billing.service.js';
import { ENV, STRIPE } from './stripe.provider.js';
import { WebhookService } from './webhook.service.js';

class CheckoutDto {
  @IsIn(['month', 'year']) interval!: 'month' | 'year';
}

@Controller('billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly webhook: WebhookService,
    @Inject(STRIPE) private readonly stripe: Stripe,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post('checkout')
  checkout(@CurrentUser() u: AuthUser, @Body() dto: CheckoutDto) {
    return this.billing.checkout(u, dto.interval);
  }

  @Post('portal')
  portal(@CurrentUser() u: AuthUser) {
    return this.billing.portal(u.uid);
  }

  /** Autenticada só pela assinatura do Stripe sobre o corpo bruto. */
  @Public()
  @SkipThrottle()
  @Post('webhook')
  @HttpCode(200)
  async receive(@Req() req: { rawBody?: Buffer }, @Headers('stripe-signature') signature?: string) {
    if (!signature || !req.rawBody) throw new BadRequestException('Assinatura ausente.');
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(req.rawBody, signature, this.env.stripeWebhookSecret);
    } catch {
      throw new BadRequestException('Assinatura inválida.');
    }
    return { received: true, result: await this.webhook.handle(event) };
  }
}
