import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator.js';
import { AccountsService } from './accounts.service.js';
import { CreateAccountDto, UpdateAccountDto } from './dto.js';

@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query('archived') archived?: string) {
    return this.accounts.list(u.uid, archived === 'true');
  }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateAccountDto) {
    return this.accounts.create(u.uid, dto);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateAccountDto) {
    return this.accounts.update(u.uid, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async archive(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.accounts.archive(u.uid, id);
  }
}
