import { Body, Controller, Delete, Get, Param, Post, Put, Query } from "@nestjs/common";
import { IsIn, IsOptional, IsString } from "class-validator";
import { Roles } from "../auth/roles.decorator";
import { WorkitService } from "./workit.service";

class UpsertSupplierDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsIn(["REGULAR", "WALK_IN", "VENDOR"])
  traderType?: "REGULAR" | "WALK_IN" | "VENDOR";

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  vehiclePlate?: string;

  @IsOptional()
  @IsString()
  taxCode?: string;
}

@Controller("suppliers")
export class SuppliersController {
  constructor(private readonly workit: WorkitService) {}

  @Get()
  list(
    @Query("traderType") traderType?: string,
    @Query("q") q?: string
  ) {
    return this.workit.listSuppliers({ traderType, q });
  }

  @Post()
  @Roles("admin", "accountant", "warehouse")
  create(@Body() input: UpsertSupplierDto) {
    return this.workit.createSupplier(input);
  }

  @Put(":id")
  @Roles("admin", "accountant", "warehouse")
  update(@Param("id") id: string, @Body() input: Partial<UpsertSupplierDto>) {
    return this.workit.updateSupplier(id, input);
  }

  @Delete(":id")
  @Roles("admin", "accountant")
  remove(@Param("id") id: string) {
    return this.workit.deleteSupplier(id);
  }
}
