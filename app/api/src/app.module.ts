import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { EntitlementModule } from './entitlement/entitlement.module.js';
import { FirebaseModule } from './firebase/firebase.module.js';
import { FirebaseAuthGuard } from './auth/firebase-auth.guard.js';
import { MeModule } from './me/me.module.js';
import { AccountsModule } from './accounts/accounts.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { TransactionsModule } from './transactions/transactions.module.js';
import { SummaryModule } from './summary/summary.module.js';
import { BillingModule } from './billing/billing.module.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]), FirebaseModule, EntitlementModule, MeModule, AccountsModule, CategoriesModule, TransactionsModule, SummaryModule, BillingModule],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: FirebaseAuthGuard },
  ],
})
export class AppModule {}
