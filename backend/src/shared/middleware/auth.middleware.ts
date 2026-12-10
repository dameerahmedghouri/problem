import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import { AccessPayload } from "../../modules/auth/token.service";
import { UserRole } from "../../modules/auth/user.model";
import { AppError } from "../errors/AppError";

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; role: UserRole };
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError("Missing authorization token", 401, "UNAUTHORIZED");
  }

  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessPayload;
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch {
    throw new AppError("Access token invalid or expired", 401, "TOKEN_EXPIRED");
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw new AppError("You do not have permission for this resource", 403, "FORBIDDEN");
    }
    next();
  };
}
