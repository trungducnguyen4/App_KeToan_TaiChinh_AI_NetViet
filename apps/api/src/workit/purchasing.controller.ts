import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { IsArray, IsDateString, IsIn, IsNumber, IsOptional, IsString } from "class-validator";
import type { Response } from "express";
import { Roles } from "../auth/roles.decorator";
import {
  WorkitService,
  CreatePurchasingInvoiceInput,
  PurchasingAttachmentInput
} from "./workit.service";

interface UploadedMulterFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

class CreatePurchasingInvoiceDto implements CreatePurchasingInvoiceInput {
  @IsIn(["PURCHASE_SLIP", "VAT_INVOICE"])
  docType!: "PURCHASE_SLIP" | "VAT_INVOICE";

  @IsString()
  voucherNo!: string;

  @IsDateString()
  voucherDate!: string;

  @IsString()
  supplierName!: string;

  @IsOptional()
  @IsString()
  supplierCode?: string;

  @IsOptional()
  @IsIn(["REGULAR", "WALK_IN", "VENDOR"])
  traderType?: "REGULAR" | "WALK_IN" | "VENDOR";

  @IsOptional()
  @IsString()
  supplierPhone?: string;

  @IsOptional()
  @IsString()
  supplierAddress?: string;

  @IsOptional()
  @IsString()
  taxCode?: string;

  @IsOptional()
  @IsString()
  counterpartyAddress?: string;

  @IsOptional()
  @IsString()
  counterpartyIdNo?: string;

  @IsOptional()
  @IsString()
  paymentMethodLabel?: string;

  @IsOptional()
  @IsString()
  taxAuthorityCode?: string;

  @IsOptional()
  @IsString()
  vatRateLabel?: string;

  @IsOptional()
  @IsString()
  invoiceSeries?: string;

  @IsOptional()
  @IsString()
  invoiceTemplate?: string;

  @IsIn(["RAW_MATERIAL", "PROCESSING", "OVERHEAD"])
  costCategory!: "RAW_MATERIAL" | "PROCESSING" | "OVERHEAD";

  @IsOptional()
  @IsIn(["EP", "LOC", "DONG_PHUY"])
  processStage?: "EP" | "LOC" | "DONG_PHUY";

  @IsIn(["BATCH", "PERIOD"])
  allocationMode!: "BATCH" | "PERIOD";

  @IsOptional()
  @IsString()
  batchId?: string;

  @IsOptional()
  @IsString()
  vehiclePlate?: string;

  @IsOptional()
  @IsNumber()
  grossWeightKg?: number;

  @IsOptional()
  @IsNumber()
  tareWeightKg?: number;

  @IsOptional()
  @IsNumber()
  netWeightKg?: number;

  @IsOptional()
  @IsNumber()
  unitPrice?: number;

  @IsOptional()
  @IsNumber()
  handlingFee?: number;

  @IsNumber()
  subtotal!: number;

  @IsOptional()
  @IsNumber()
  vatRate?: number;

  @IsOptional()
  @IsNumber()
  vatAmount?: number;

  @IsNumber()
  totalAmount!: number;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  createdBy?: string;

  @IsOptional()
  @IsArray()
  attachments?: PurchasingAttachmentInput[];
}

class CreatePaymentDto {
  @IsIn(["cash", "bank"])
  paymentChannel!: "cash" | "bank";

  @IsOptional()
  @IsString()
  cashBookCode?: string;

  @IsOptional()
  @IsString()
  bankAccountCode?: string;

  @IsOptional()
  @IsString()
  createdBy?: string;

  @IsOptional()
  @IsArray()
  attachments?: PurchasingAttachmentInput[];
}

@Controller("purchasing")
export class PurchasingController {
  constructor(private readonly workit: WorkitService) {}

  @Get("invoices")
  list(
    @Query("q") q?: string,
    @Query("docType") docType?: string,
    @Query("costCategory") costCategory?: string,
    @Query("allocationMode") allocationMode?: string,
    @Query("paymentStatus") paymentStatus?: string
  ) {
    return this.workit.listPurchasingInvoices({
      q,
      docType,
      costCategory,
      allocationMode,
      paymentStatus
    });
  }

  @Get("check-duplicate")
  checkDuplicate(
    @Query("taxCode") taxCode?: string,
    @Query("series") series?: string,
    @Query("invoiceNo") invoiceNo?: string,
    @Query("docType") docType?: string
  ) {
    return this.workit.checkDuplicateInvoice({
      taxCode,
      series,
      invoiceNo,
      docType
    });
  }

  @Post("upload")
  @Roles("admin", "accountant", "warehouse")
  @UseInterceptors(
    FilesInterceptor("files", 3, {
      limits: { fileSize: 10 * 1024 * 1024 }
    })
  )
  uploadAttachments(
    @UploadedFiles() files: UploadedMulterFile[],
    @Body("voucherNo") voucherNo?: string,
    @Body("voucherDate") voucherDate?: string,
    @Body("docType") docType?: string,
    @Body("costCategory") costCategory?: string
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException("Vui lòng chọn ít nhất 1 tệp để tải lên.");
    }
    return this.workit.savePurchasingUploadedFiles(files, {
      voucherNo,
      voucherDate,
      docType,
      costCategory
    });
  }

  @Get("attachments/:id/download")
  async downloadAttachment(@Param("id") id: string, @Res() res: Response) {
    const fileInfo = await this.workit.getPurchasingAttachmentFile(id);
    res.download(fileInfo.absolutePath, fileInfo.originalName);
  }

  @Post("invoices")
  @Roles("admin", "accountant", "warehouse")
  create(@Body() input: CreatePurchasingInvoiceDto) {
    return this.workit.createPurchasingInvoice(input);
  }

  @Post("invoices/:id/create-payment")
  @Roles("admin", "accountant")
  createPayment(@Param("id") id: string, @Body() input: CreatePaymentDto) {
    return this.workit.createPaymentForInvoice(id, input);
  }

  @Post("invoices/:id/attachments")
  @Roles("admin", "accountant", "warehouse")
  @UseInterceptors(
    FilesInterceptor("files", 3, {
      limits: { fileSize: 10 * 1024 * 1024 }
    })
  )
  attachFiles(
    @Param("id") id: string,
    @UploadedFiles() files: UploadedMulterFile[]
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException("Vui lòng chọn ít nhất 1 tệp để tải lên.");
    }
    return this.workit.attachFilesToPurchasingInvoice(id, files);
  }

  @Put("invoices/:id")
  @Roles("admin", "accountant", "warehouse")
  updateInvoice(@Param("id") id: string, @Body() input: Record<string, any>) {
    return this.workit.updatePurchasingInvoice(id, input);
  }

  @Delete("invoices/:id")
  @Roles("admin", "accountant")
  deleteInvoice(@Param("id") id: string) {
    return this.workit.deletePurchasingInvoice(id);
  }
}
