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

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService
  ) {}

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

      const dbUser = authUserId
        ? await this.prisma.user.findFirst({
            where: {
              OR: [
                { authUserId },
                ...(email ? [{ email }] : [])
              ]
            }
          })
        : null;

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
