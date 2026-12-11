import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MAX_BALANCE = 99_999_999_999;

export class CreateAccountDto {
  @Transform(trim) @IsString() @Length(1, 40) name!: string;
  @IsInt() @Min(-MAX_BALANCE) @Max(MAX_BALANCE) initialBalanceCents!: number;
}

export class UpdateAccountDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 40) name?: string;
  @IsOptional() @IsInt() @Min(-MAX_BALANCE) @Max(MAX_BALANCE) initialBalanceCents?: number;
}
