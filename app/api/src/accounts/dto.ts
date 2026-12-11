import { IsBoolean, IsInt, IsString, Length, Max, Min } from 'class-validator';
import { OptionalNonNull } from '../common/optional-non-null.js';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MAX_BALANCE = 99_999_999_999;

export class CreateAccountDto {
  @Transform(trim) @IsString() @Length(1, 40) name!: string;
  @IsInt() @Min(-MAX_BALANCE) @Max(MAX_BALANCE) initialBalanceCents!: number;
}

export class UpdateAccountDto {
  @OptionalNonNull() @Transform(trim) @IsString() @Length(1, 40) name?: string;
  @OptionalNonNull() @IsInt() @Min(-MAX_BALANCE) @Max(MAX_BALANCE) initialBalanceCents?: number;
  /** false = restaurar uma conta arquivada (respeita o limite do plano). */
  @OptionalNonNull() @IsBoolean() archived?: boolean;
}
