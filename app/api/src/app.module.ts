import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { UserThrottlerGuard } from './throttler.guard.js';
import { EntitlementModule } from './entitlement/entitlement.module.js';
import { FirebaseModule } from './firebase/firebase.module.js';
import { FirebaseAuthGuard } from './auth/firebase-auth.guard.js';
import { MeModule } from './me/me.module.js';
import { AccountsModule } from './accounts/accounts.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { TransactionsModule } from './transactions/transactions.module.js';
import { SummaryModule } from './summary/summary.module.js';
import { StripeModule } from './billing/stripe.module.js';
import { BillingModule } from './billing/billing.module.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]), FirebaseModule, StripeModule, EntitlementModule, MeModule, AccountsModule, CategoriesModule, TransactionsModule, SummaryModule, BillingModule],
  controllers: [HealthController],
  providers: [
    // Ordem importa: autentica primeiro, para o limite poder usar o uid.
    { provide: APP_GUARD, useClass: FirebaseAuthGuard },
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
  ],
})
export class AppModule {}
