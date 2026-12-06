import { Controller, Get, Query } from "@nestjs/common";
import { Roles } from "../auth/roles.decorator";
import { WorkitService } from "./workit.service";

@Controller("debts")
export class DebtsController {
  constructor(private readonly workit: WorkitService) {}

  @Get("summary")
  @Roles("admin", "accountant", "warehouse")
  getSummary(
    @Query("period") period?: string,
    @Query("side") side?: string
  ) {
    return this.workit.getDebtsSummary({ period, side });
  }
}
