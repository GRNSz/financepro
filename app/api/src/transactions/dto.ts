import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { Transform } from 'class-transformer';
import { PartialType } from '@nestjs/mapped-types';
import { IsRealDate } from '../common/is-real-date.js';
import { MONTH_RE } from '../common/month.js';

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateTransactionDto {
  @IsIn(['income', 'expense']) type!: 'income' | 'expense';
  @IsInt() @Min(1) @Max(999_999_999) amountCents!: number;
  @IsRealDate() date!: string;
  @IsString() @Matches(ID_RE) accountId!: string;
  @IsString() @Matches(ID_RE) categoryId!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(140) note?: string;
}

export class UpdateTransactionDto extends PartialType(CreateTransactionDto) {}

export class ListTransactionsQuery {
  @Matches(MONTH_RE) month!: string;
  @IsOptional() @IsString() @Matches(ID_RE) categoryId?: string;
  @IsOptional() @IsString() @Matches(ID_RE) accountId?: string;
}

export class ExportQuery {
  @Matches(MONTH_RE) month!: string;
}
