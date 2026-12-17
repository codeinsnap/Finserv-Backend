import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';

interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    req.validated = req.validated ?? {};

    if (schemas.params) {
      const parsedParams = schemas.params.parse(req.params);
      req.validated.params = parsedParams;
    }

    if (schemas.query) {
      const parsedQuery = schemas.query.parse(req.query);
      req.validated.query = parsedQuery;
    }

    if (schemas.body) {
      const parsedBody = schemas.body.parse(req.body);
      req.body = parsedBody;
      req.validated.body = parsedBody;
    }

    next();
  };
}
