import { IsIn, IsString, Length, Matches } from 'class-validator';
import { OptionalNonNull } from '../common/optional-non-null.js';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const HEX = /^#[0-9A-Fa-f]{6}$/;

export class CreateCategoryDto {
  @Transform(trim) @IsString() @Length(1, 30) name!: string;
  @IsIn(['income', 'expense']) type!: 'income' | 'expense';
  @Matches(HEX) color!: string;
}

export class UpdateCategoryDto {
  @OptionalNonNull() @Transform(trim) @IsString() @Length(1, 30) name?: string;
  @OptionalNonNull() @Matches(HEX) color?: string;
}
