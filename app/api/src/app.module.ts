import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { EntitlementModule } from './entitlement/entitlement.module.js';
import { FirebaseModule } from './firebase/firebase.module.js';
import { FirebaseAuthGuard } from './auth/firebase-auth.guard.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]), FirebaseModule, EntitlementModule],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: FirebaseAuthGuard },
  ],
})
export class AppModule {}
