import { ValidateIf } from 'class-validator';

/**
 * Campo opcional que NÃO aceita null: `@IsOptional()` pula a validação de null também,
 * deixando `{"amountCents": null}` passar num PATCH. Aqui só `undefined` pula a validação.
 */
export const OptionalNonNull = () => ValidateIf((_obj, value) => value !== undefined);
