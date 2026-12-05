import { Controller, Get, Req } from "@nestjs/common";
import type { AuthenticatedRequestUser } from "./supabase-auth.guard";

@Controller("auth")
export class AuthController {
  @Get("me")
  me(@Req() req: { user?: AuthenticatedRequestUser }) {
    return {
      authenticated: Boolean(req.user),
      user: req.user ?? null
    };
  }
}
