import type { Express, Request, RequestHandler } from "express";

const DEFAULT_USER_ID = process.env.DEFAULT_USER_ID ?? "demo-user";
const DEFAULT_TENANT_ID =
  process.env.DEFAULT_TENANT_ID ?? "demo-tenant";
const TENANT_HEADER =
  process.env.TENANT_HEADER_NAME ?? "X-Tenant-ID";
const USER_HEADER =
  process.env.USER_HEADER_NAME ?? "X-User-ID";

export interface AuthenticatedUser {
  claims: {
    sub: string;
    tenant_id: string;
  };
  tenantId: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  tenantId?: string;
}

function resolveUser(req: Request): AuthenticatedUser | null {
  const headerUserId = req.header(USER_HEADER);
  const headerTenantId = req.header(TENANT_HEADER);

  const userId = (headerUserId ?? DEFAULT_USER_ID)?.trim();
  if (!userId) {
    return null;
  }

  const tenantId = (headerTenantId ?? DEFAULT_TENANT_ID ?? userId).trim();

  return {
    claims: {
      sub: userId,
      tenant_id: tenantId,
    },
    tenantId,
  };
}

export async function setupAuth(app: Express): Promise<void> {
  app.use((req, _res, next) => {
    const user = resolveUser(req);
    if (user) {
      (req as AuthenticatedRequest).user = user;
      (req as AuthenticatedRequest).tenantId = user.tenantId;
    }
    next();
  });
}

export const isAuthenticated: RequestHandler = (req, res, next) => {
  const authReq = req as AuthenticatedRequest;

  if (!authReq.user) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  next();
};
