import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator.js';
import { TransactionsService } from './transactions.service.js';
import { CreateTransactionDto, ExportQuery, ListTransactionsQuery, UpdateTransactionDto } from './dto.js';

@Controller('transactions')
export class TransactionsController {
  constructor(private readonly tx: TransactionsService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query() q: ListTransactionsQuery) {
    return this.tx.list(u.uid, q);
  }

  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="lancamentos.csv"')
  exportCsv(@CurrentUser() u: AuthUser, @Query() q: ExportQuery) {
    return this.tx.exportCsv(u.uid, q.month);
  }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateTransactionDto) {
    return this.tx.create(u.uid, dto);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateTransactionDto) {
    return this.tx.update(u.uid, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.tx.remove(u.uid, id);
  }
}
