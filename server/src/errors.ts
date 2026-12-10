export type ErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'ALREADY_BILLED'
  | 'NOTHING_TO_INVOICE'
  | 'TIMER_ACTIVE'
  | 'NO_TIMER'
  | 'INTERNAL';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  NOT_FOUND: 404,
  NO_TIMER: 404,
  CONFLICT: 409,
  ALREADY_BILLED: 409,
  NOTHING_TO_INVOICE: 409,
  TIMER_ACTIVE: 409,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.status = STATUS[code];
  }
}
