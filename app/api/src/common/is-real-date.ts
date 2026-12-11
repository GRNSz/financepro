import { registerDecorator, type ValidationOptions } from 'class-validator';

export function isRealDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function IsRealDate(options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'isRealDate',
      target: target.constructor,
      propertyName,
      options: { message: 'date deve ser uma data real YYYY-MM-DD', ...options },
      validator: { validate: isRealDate },
    });
}
