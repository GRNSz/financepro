import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator.js';
import { ExportQuery as MonthQuery } from '../transactions/dto.js';
import { SummaryService } from './summary.service.js';

@Controller('summary')
export class SummaryController {
  constructor(private readonly summary: SummaryService) {}

  @Get()
  get(@CurrentUser() u: AuthUser, @Query() q: MonthQuery) {
    return this.summary.forMonth(u.uid, q.month);
  }
}
