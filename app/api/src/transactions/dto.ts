import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { Transform } from 'class-transformer';
import { IsRealDate } from '../common/is-real-date.js';
import { MONTH_RE } from '../common/month.js';
import { OptionalNonNull } from '../common/optional-non-null.js';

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

/** Cada campo é opcional, mas nunca null (exceto note, que pode ser limpa com '' ou null). */
export class UpdateTransactionDto {
  @OptionalNonNull() @IsIn(['income', 'expense']) type?: 'income' | 'expense';
  @OptionalNonNull() @IsInt() @Min(1) @Max(999_999_999) amountCents?: number;
  @OptionalNonNull() @IsRealDate() date?: string;
  @OptionalNonNull() @IsString() @Matches(ID_RE) accountId?: string;
  @OptionalNonNull() @IsString() @Matches(ID_RE) categoryId?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(140) note?: string | null;
}

export class ListTransactionsQuery {
  @Matches(MONTH_RE) month!: string;
  @IsOptional() @IsString() @Matches(ID_RE) categoryId?: string;
  @IsOptional() @IsString() @Matches(ID_RE) accountId?: string;
}

export class ExportQuery {
  @Matches(MONTH_RE) month!: string;
}
