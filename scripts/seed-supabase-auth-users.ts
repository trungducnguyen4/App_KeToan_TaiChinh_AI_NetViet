import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";

const prisma = new PrismaClient();

async function main() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!supabaseUrl || !secretKey || secretKey === "YOUR_SUPABASE_SECRET_KEY") {
    throw new Error("Thiếu SUPABASE_URL hoặc SUPABASE_SECRET_KEY trong .env");
  }

  const supabase = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const users = await prisma.user.findMany({
    where: { status: "active" },
    include: {
      roles: {
        include: { role: true }
      }
    }
  });

  console.log(`Đang đồng bộ ${users.length} tài khoản sang Supabase Auth...\n`);
  const summary: Array<{ username: string; email: string; tempPassword: string; roles: string; status: string }> = [];

  for (const user of users) {
    const email = user.email && user.email.includes("@") ? user.email : `${user.username}@daudua.local`;
    const roleCodes = user.roles.map((r) => r.role.code);
    const roles = roleCodes.length > 0 ? roleCodes : ["admin"];
    const tempPassword = user.passwordHash && user.passwordHash.length >= 6 ? user.passwordHash : "DauDua@2026!";

    if (user.authUserId) {
      await supabase.auth.admin.updateUserById(user.authUserId, {
        app_metadata: { roles, username: user.username, organization_id: user.organizationId }
      });
      summary.push({ username: user.username, email, tempPassword: "(giữ nguyên)", roles: roles.join(","), status: "UPDATED" });
      continue;
    }

    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name: user.fullName, username: user.username },
      app_metadata: { roles, username: user.username, organization_id: user.organizationId }
    });

    if (error) {
      console.error(`Lỗi tạo user ${user.username}:`, error.message);
      summary.push({ username: user.username, email, tempPassword, roles: roles.join(","), status: `ERROR: ${error.message}` });
      continue;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { authUserId: data.user.id, email }
    });

    summary.push({ username: user.username, email, tempPassword, roles: roles.join(","), status: "CREATED" });
  }

  console.table(summary);
}

main()
  .catch((err) => {
    console.error("Lỗi seed Supabase Auth:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
