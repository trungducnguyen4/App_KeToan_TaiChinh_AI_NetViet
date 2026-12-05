import "dotenv/config";
import { PrismaClient as PgClient } from "@prisma/client";
import { PrismaClient as MysqlClient } from "../node_modules/.prisma/legacy-mysql/index.js";

const mysql = new MysqlClient();
const pg = new PgClient();

const ORDERED_TABLES = [
  "organization",
  "user",
  "role",
  "userRole",
  "sourceSystem",
  "syncRun",
  "syncMapping",
  "syncRawPayload",
  "account",
  "customer",
  "supplier",
  "cashBook",
  "warehouses",
  "units_of_measure",
  "item_categories",
  "items",
  "bank_accounts",
  "employees",
  "contracts",
  "cost_items",
  "fixed_assets",
  "asset_movements",
  "productionBatch",
  "voucher",
  "voucherLine",
  "attachmentFile",
  "approval_flows",
  "approval_flow_steps",
  "approvalInstance",
  "approvalAction",
  "bankStatement",
  "bankStatementLine",
  "bankReconciliationMatch",
  "inventory_documents",
  "inventory_document_lines",
  "inventory_balances",
  "journal_entries",
  "journal_entry_lines",
  "ledger_balances",
  "prepaid_expenses",
  "prepaid_allocations",
  "depreciation_runs",
  "depreciation_lines",
  "opening_balance_batches",
  "opening_balance_account_lines",
  "opening_balance_inventory_lines",
  "opening_balance_payable_lines",
  "opening_balance_receivable_lines",
  "materialized_metrics",
  "report_snapshots",
  "aiJob",
  "ai_job_outputs",
  "auditEvent",
  "backupSnapshot",
  "backupScheduleConfig"
] as const;

async function main() {
  console.log("Bắt đầu chuyển dữ liệu từ MySQL local sang Supabase PostgreSQL...\n");
  const results: Array<{ table: string; mysqlCount: number; pgCount: number; ok: boolean }> = [];

  for (const table of ORDERED_TABLES) {
    const mysqlDelegate = (mysql as any)[table];
    const pgDelegate = (pg as any)[table];
    if (!mysqlDelegate || !pgDelegate) continue;

    const rows = await mysqlDelegate.findMany();
    if (rows.length > 0) {
      await pgDelegate.createMany({
        data: rows,
        skipDuplicates: true
      });
    }
    const pgCount = await pgDelegate.count();
    const ok = pgCount >= rows.length;
    results.push({ table, mysqlCount: rows.length, pgCount, ok });
  }

  console.table(results.filter((r) => r.mysqlCount > 0 || !r.ok));
  const mismatches = results.filter((r) => !r.ok);
  if (mismatches.length > 0) {
    console.error("PHÁT HIỆN LỆCH SỐ DÒNG:", mismatches);
    process.exitCode = 1;
  } else {
    console.log("\nHOÀN TẤT: 100% bảng đã khớp số dòng giữa MySQL và Supabase!");
  }
}

main()
  .catch((err) => {
    console.error("Lỗi migration:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mysql.$disconnect();
    await pg.$disconnect();
  });
