import { betterAuth } from "better-auth";
import { username } from "better-auth/plugins";
import { hashPassword, verifyPassword } from "../shared/password.ts";

// Better Auth on D1. No public sign-up: admins create users through /api/admin/users.
// baseURL comes from the request, so the same build works on localhost, workers.dev and a custom domain.
export function createAuth(env: Env, requestUrl: string) {
  const origin = new URL(requestUrl).origin;
  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: origin,
    basePath: "/api/auth",
    trustedOrigins: [origin],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      password: { hash: hashPassword, verify: verifyPassword },
    },
    plugins: [username()],
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 }, // 30 days, refreshed daily
  });
}
