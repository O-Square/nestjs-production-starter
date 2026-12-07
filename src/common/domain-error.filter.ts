import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { ConflictError, NotFoundError } from './errors.js';

const STATUS = new Map<Function, HttpStatus>([
  [NotFoundError, HttpStatus.NOT_FOUND],
  [ConflictError, HttpStatus.CONFLICT],
]);

/** Turns domain errors into HTTP responses, in Nest's usual error shape. */
@Catch(NotFoundError, ConflictError)
export class DomainErrorFilter implements ExceptionFilter {
  catch(error: NotFoundError | ConflictError, host: ArgumentsHost) {
    const status = STATUS.get(error.constructor) ?? HttpStatus.BAD_REQUEST;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({
        statusCode: status,
        error: status === HttpStatus.NOT_FOUND ? 'Not Found' : 'Conflict',
        message: error.message,
      });
  }
}
