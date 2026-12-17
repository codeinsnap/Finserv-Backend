import type { Request } from 'express';

export function getRequestMeta(req: Request): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  return {
    ipAddress: req.ip ?? req.socket?.remoteAddress ?? null,
    userAgent: req.get('user-agent') ?? null,
  };
}
