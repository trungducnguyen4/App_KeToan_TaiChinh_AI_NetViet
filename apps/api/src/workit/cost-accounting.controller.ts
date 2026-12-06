import { Controller, Get, Query } from "@nestjs/common";
import { Roles } from "../auth/roles.decorator";
import { WorkitService } from "./workit.service";

@Controller("cost-accounting")
export class CostAccountingController {
  constructor(private readonly workit: WorkitService) {}

  @Get("summary")
  @Roles("admin", "accountant", "warehouse")
  getSummary(@Query("period") period?: string) {
    return this.workit.getCostAccountingSummary(period);
  }

  @Get("export-package")
  @Roles("admin", "accountant")
  getExportPackage(@Query("period") period?: string) {
    return this.workit.exportCostReportPackage(period);
  }
}
