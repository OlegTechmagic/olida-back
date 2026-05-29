import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

@ValidatorConstraint({ name: 'operatingHours', async: false })
export class OperatingHoursConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (!Array.isArray(value) || value.length !== 7) return false;
    return value.every((entry) => {
      if (typeof entry !== 'object' || entry === null) return false;
      const { open, close } = entry as { open: unknown; close: unknown };
      if (open === null && close === null) return true;
      if (typeof open !== 'string' || typeof close !== 'string') return false;
      if (!TIME_RE.test(open) || !TIME_RE.test(close)) return false;
      return open < close;
    });
  }

  defaultMessage(): string {
    return 'operatingHours must have exactly 7 entries; each entry is either { open: null, close: null } or { open: "HH:mm", close: "HH:mm" } with open < close';
  }
}

export function IsOperatingHours(options?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options,
      validator: OperatingHoursConstraint,
    });
  };
}
