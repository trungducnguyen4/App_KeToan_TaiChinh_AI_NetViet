import { Module } from "@nestjs/common";
import { ApprovalsController } from "./approvals.controller";
import { CapitalController } from "./capital.controller";
import { CashController } from "./cash.controller";
import { CostAccountingController } from "./cost-accounting.controller";
import { DebtsController } from "./debts.controller";
import { JobsController } from "./jobs.controller";
import { ModulesController } from "./modules.controller";
import { ProductionController } from "./production.controller";
import { PurchasingController } from "./purchasing.controller";
import { SalesController } from "./sales.controller";
import { StorageService } from "../storage/storage.service";
import { SuppliersController } from "./suppliers.controller";
import { SyncController } from "./sync.controller";
import { SystemController } from "./system.controller";
import { SystemService } from "./system.service";
import { TaxLookupController } from "./tax-lookup.controller";
import { VouchersController } from "./vouchers.controller";
import { WorkitService } from "./workit.service";

@Module({
  controllers: [
    ModulesController,
    VouchersController,
    PurchasingController,
    ProductionController,
    SalesController,
    SuppliersController,
    CostAccountingController,
    DebtsController,
    CashController,
    CapitalController,
    ApprovalsController,
    SyncController,
    TaxLookupController,
    JobsController,
    SystemController
  ],
  providers: [WorkitService, SystemService, StorageService],
  exports: [WorkitService, SystemService, StorageService]
})
export class WorkitModule {}
