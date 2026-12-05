import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { PrismaService } from "../prisma/prisma.service";
import { IS_PUBLIC_KEY } from "./public.decorator";

export interface AuthenticatedRequestUser {
  authUserId: string;
  appUserId: string | null;
  organizationId: string | null;
  username: string;
  fullName: string;
  email: string | null;
  roles: string[];
}

interface CachedDbUser {
  id: string;
  organizationId: string;
  username: string;
  fullName: string;
  email: string | null;
}

const AUTH_USER_CACHE_TTL_MS = 60_000;
const AUTH_USER_CACHE_MAX_SIZE = 500;

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
  private readonly userCache = new Map<string, { user: CachedDbUser | null; expiresAt: number }>();

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService
  ) {}

  invalidateUserCache(authUserId?: string) {
    if (authUserId) {
      this.userCache.delete(authUserId);
    } else {
      this.userCache.clear();
    }
  }

  private async resolveDbUser(authUserId: string, email: string | null): Promise<CachedDbUser | null> {
    if (!authUserId) return null;

    const now = Date.now();
    const cached = this.userCache.get(authUserId);
    if (cached && cached.expiresAt > now) {
      return cached.user;
    }

    // Prefer unique index lookup on uq_users_auth_user_id before falling back to email
    let dbUser = await this.prisma.user.findUnique({
      where: { authUserId },
      select: {
        id: true,
        organizationId: true,
        username: true,
        fullName: true,
        email: true
      }
    });

    if (!dbUser && email) {
      dbUser = await this.prisma.user.findFirst({
        where: { email },
        select: {
          id: true,
          organizationId: true,
          username: true,
          fullName: true,
          email: true
        }
      });
    }

    if (this.userCache.size >= AUTH_USER_CACHE_MAX_SIZE) {
      const oldestKey = this.userCache.keys().next().value;
      if (oldestKey) this.userCache.delete(oldestKey);
    }
    this.userCache.set(authUserId, { user: dbUser, expiresAt: now + AUTH_USER_CACHE_TTL_MS });
    return dbUser;
  }

  private getJwks(supabaseUrl: string) {
    if (!this.jwks) {
      this.jwks = createRemoteJWKSet(new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`));
    }
    return this.jwks;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass()
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<{
      method?: string;
      headers: Record<string, string | undefined>;
      query?: Record<string, string | undefined>;
      user?: AuthenticatedRequestUser;
    }>();

    if (request.method === "OPTIONS") {
      return true;
    }

    const authHeader = request.headers["authorization"] || request.headers["Authorization"];
    let token: string | undefined;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    } else if (request.query?.token) {
      token = String(request.query.token).trim();
    }

    if (!token) {
      throw new UnauthorizedException("Thiếu mã xác thực (Bearer token). Vui lòng đăng nhập lại.");
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    if (!supabaseUrl) {
      throw new UnauthorizedException("Máy chủ chưa cấu hình SUPABASE_URL.");
    }

    try {
      const { payload } = await jwtVerify(token, this.getJwks(supabaseUrl), {
        issuer: `${supabaseUrl}/auth/v1`,
        audience: "authenticated"
      });

      const authUserId = String(payload.sub || "");
      const email = typeof payload.email === "string" ? payload.email : null;
      // Only trust app_metadata (never user_metadata) for authorization roles
      const appMeta = (payload.app_metadata ?? {}) as { roles?: unknown; username?: string; organization_id?: string };
      const roles = Array.isArray(appMeta.roles)
        ? appMeta.roles.filter((r): r is string => typeof r === "string")
        : [];

      const dbUser = await this.resolveDbUser(authUserId, email);

      request.user = {
        authUserId,
        appUserId: dbUser?.id ?? null,
        organizationId: dbUser?.organizationId ?? appMeta.organization_id ?? null,
        username: dbUser?.username ?? appMeta.username ?? email ?? "user",
        fullName: dbUser?.fullName ?? dbUser?.username ?? email ?? "Người dùng",
        email: dbUser?.email ?? email,
        roles
      };

      return true;
    } catch {
      throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
    }
  }
}
