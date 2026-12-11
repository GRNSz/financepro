import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { CategoriesModule } from '../categories/categories.module.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { SummaryController } from './summary.controller.js';
import { SummaryService } from './summary.service.js';

@Module({
  imports: [AccountsModule, CategoriesModule, TransactionsModule],
  controllers: [SummaryController],
  providers: [SummaryService],
})
export class SummaryModule {}
