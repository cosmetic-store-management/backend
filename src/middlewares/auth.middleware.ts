import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import type { UserDocument } from "../contexts/identity/user/models/user.schema.js";
import { prisma } from "../shared/database/prisma.js";
import { unauthorized, forbidden } from "../shared/errors/httpErrors.js";

// Extend Express Request to include `user`
declare global {
  namespace Express {
    interface User extends UserDocument {}
    interface Request {
      user?: User;
    }
  }
}

async function findAuthUserById(id: string): Promise<Express.User | null> {
  if (!id) return null;
  const row = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      avatar: true,
      role: true,
      isActive: true,
      points: true,
      tier: true,
      branchId: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!row) return null;
  return {
    ...row,
    _id: row.id,
  } as unknown as Express.User;
}

/**
 * authenticate — Validate JWT and attach req.user when valid.
 */
export const authenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer "))
      throw unauthorized("You are not logged in");

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET!,
    ) as jwt.JwtPayload;

    const user = await findAuthUserById(String(decoded.id ?? ""));
    if (!user) throw unauthorized("User does not exist");
    if (!user.isActive) throw forbidden("Your account has been locked");

    req.user = user;

    next();
  } catch (error) {
    if ((error as Error).name === "JsonWebTokenError")
      return next(unauthorized("Invalid token"));
    if ((error as Error).name === "TokenExpiredError")
      return next(unauthorized("Token has expired"));
    next(error);
  }
};

/**
 * optionalAuthenticate — Extract req.user if a valid token exists; otherwise continue.
 */
export const optionalAuthenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET!,
      ) as jwt.JwtPayload;

      const user = await findAuthUserById(String(decoded.id ?? ""));
      if (user && user.isActive) {
        req.user = user;
      }
    }
    next();
  } catch {
    // If the token is invalid or expired, treat the request as unauthenticated.
    next();
  }
};

/**
 * authorize(...roles) — Check role. Must be used after authenticate.
 */
export const authorize =
  (...roles: string[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(unauthorized("You are not logged in"));
    if (!roles.includes(req.user.role))
      return next(forbidden("You do not have permission to perform this action"));
    next();
  };

/**
 * requirePermission — Check a specific permission (ACL). Must be used after authenticate.
 * Owner and manager bypass all permission checks by default.
 */
export const requirePermission =
  (permission: string) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(unauthorized("You are not logged in"));
    if (req.user.role === "owner" || req.user.role === "manager") return next();
    if (req.user.role === "customer")
      return next(
        forbidden("Customers do not have access to the admin system"),
      );

    if (!req.user.permissions?.includes(permission as any)) {
      return next(forbidden(`You do not have permission: ${permission}`));
    }
    next();
  };

// ── Role helpers ──────────────────────────────────────────────────────────────
// Use directly in routes instead of calling authorize() with manual strings.

/** Owner only */
export const isOwner = authorize("owner", "admin");

/** Owner or manager */
export const isManager = authorize("owner", "admin", "manager");

/** Internal management (owner, manager, staff) */
export const isStaff = authorize("owner", "admin", "manager", "staff");

/** Logged in — any role */
export const isAuthenticated = authorize(
  "owner",
  "admin",
  "manager",
  "staff",
  "customer",
);
