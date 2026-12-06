import * as fs from "node:fs";
import * as path from "node:path";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { CounterpartyType, MatchingStatus, PaymentChannel, Prisma } from "@prisma/client";
import {
  approvalItems,
  cashDashboardMetrics,
  journalVouchers,
  workitModules,
  workitSyncContracts
} from "@domain/index";
import type {
  BankStatementLineRecord,
  BankStatementRecord,
  CashVoucherType,
  MatchingStatus as MatchingStatusType,
  ModuleKey,
  VoucherRecord
} from "@domain/types";
import { PrismaService } from "../prisma/prisma.service";

const CASH_VOUCHER_TYPES: CashVoucherType[] = ["PT", "PC", "BN", "BC"];

const DEFAULT_CONTEXT_CACHE_TTL_MS = 5 * 60_000;
const defaultContextCache = new Map<string, { value: { organization: any; user: any }; expiresAt: number }>();

export function invalidateWorkitContextCache() {
  defaultContextCache.clear();
}

@Injectable()
export class WorkitService {
  constructor(private readonly prisma: PrismaService) {}

  async listSuppliers(query?: { traderType?: string; q?: string }) {
    const context = await this.ensureDefaultContext();
    const search = query?.q?.trim().toLowerCase();

    const [suppliers, vouchers] = await Promise.all([
      this.prisma.supplier.findMany({
        where: { organizationId: context.organization.id },
        orderBy: [{ createdAt: "desc" }]
      }),
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: { in: ["PNK", "HDM"] }
        },
        include: { lines: true },
        orderBy: { voucherDate: "desc" }
      })
    ]);

    const statsByName = new Map<string, { count: number; rawKg: number; totalAmount: number; lastDate?: string }>();
    for (const v of vouchers) {
      const key = (v.supplier_name || "").trim().toLowerCase();
      if (!key) continue;
      const cur = statsByName.get(key) || { count: 0, rawKg: 0, totalAmount: 0, lastDate: undefined };
      const firstLine = v.lines.find((l) => Number(l.debit_amount) > 0) || v.lines[0];
      cur.count += 1;
      if (v.cost_category === "RAW_MATERIAL" && firstLine?.quantity) {
        cur.rawKg += Number(firstLine.quantity);
      }
      cur.totalAmount += Number(v.total_credit || 0);
      const d = v.voucherDate.toISOString().slice(0, 10);
      if (!cur.lastDate || d > cur.lastDate) cur.lastDate = d;
      statsByName.set(key, cur);
    }

    return suppliers
      .map((s) => {
        const traderType = (s.source_record_id === "REGULAR" || s.source_record_id === "WALK_IN" || s.source_record_id === "VENDOR")
          ? s.source_record_id
          : (s.name.toLowerCase().includes("thương lái") ? "REGULAR" : "VENDOR");
        const st = statsByName.get(s.name.trim().toLowerCase()) || { count: 0, rawKg: 0, totalAmount: 0, lastDate: undefined };
        return {
          id: s.id,
          code: s.code,
          name: s.name,
          traderType,
          phone: s.phone || undefined,
          address: s.address || undefined,
          vehiclePlate: s.short_name || undefined,
          taxCode: s.taxCode || undefined,
          idCardNo: s.id_card_no || undefined,
          status: s.status,
          transactionCount: st.count,
          totalRawKg: st.rawKg,
          totalAmount: st.totalAmount,
          lastTransactionDate: st.lastDate,
          createdAt: s.createdAt.toISOString()
        };
      })
      .filter((item) => {
        if (query?.traderType && query.traderType !== "ALL" && item.traderType !== query.traderType) {
          return false;
        }
        if (search) {
          const hit =
            item.name.toLowerCase().includes(search) ||
            item.code.toLowerCase().includes(search) ||
            (item.phone || "").toLowerCase().includes(search) ||
            (item.address || "").toLowerCase().includes(search) ||
            (item.vehiclePlate || "").toLowerCase().includes(search);
          if (!hit) return false;
        }
        return true;
      });
  }

  async createSupplier(input: {
    name: string;
    code?: string;
    traderType?: "REGULAR" | "WALK_IN" | "VENDOR";
    phone?: string;
    address?: string;
    vehiclePlate?: string;
    taxCode?: string;
  }) {
    const context = await this.ensureDefaultContext();
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new BadRequestException("Tên thương lái / đối tác không được để trống.");
    }
    const traderType = input.traderType || "REGULAR";
    const prefix = traderType === "WALK_IN" ? "TLVL" : traderType === "REGULAR" ? "TL" : "NCC";
    const rawCode = input.code?.trim() || `${prefix}-${Date.now().toString().slice(-5)}`;
    const dup = await this.prisma.supplier.findFirst({
      where: { organizationId: context.organization.id, code: rawCode }
    });
    const finalCode = dup ? `${prefix}-${Date.now().toString().slice(-6)}` : rawCode;

    const created = await this.prisma.supplier.create({
      data: {
        id: randomUUID(),
        organizationId: context.organization.id,
        code: finalCode,
        name: trimmedName,
        phone: input.phone?.trim() || null,
        address: input.address?.trim() || null,
        short_name: input.vehiclePlate?.trim() || null,
        taxCode: input.taxCode?.trim() || null,
        source_record_id: traderType,
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });

    await this.createAuditEvent(this.prisma, {
      organizationId: context.organization.id,
      actorUserId: context.user.id,
      entityName: "Supplier",
      entityId: created.id,
      action: "SUPPLIER_CREATED",
      afterPayload: { code: created.code, name: created.name, traderType, phone: created.phone }
    });

    return {
      id: created.id,
      code: created.code,
      name: created.name,
      traderType,
      phone: created.phone || undefined,
      address: created.address || undefined,
      vehiclePlate: created.short_name || undefined,
      taxCode: created.taxCode || undefined,
      status: created.status
    };
  }

  async updateSupplier(
    id: string,
    input: {
      name?: string;
      code?: string;
      traderType?: "REGULAR" | "WALK_IN" | "VENDOR";
      phone?: string;
      address?: string;
      vehiclePlate?: string;
      taxCode?: string;
    }
  ) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException("Không tìm thấy thương lái / đối tác.");
    }

    const updated = await this.prisma.supplier.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.code !== undefined ? { code: input.code.trim() } : {}),
        ...(input.traderType !== undefined ? { source_record_id: input.traderType } : {}),
        ...(input.phone !== undefined ? { phone: input.phone.trim() || null } : {}),
        ...(input.address !== undefined ? { address: input.address.trim() || null } : {}),
        ...(input.vehiclePlate !== undefined ? { short_name: input.vehiclePlate.trim() || null } : {}),
        ...(input.taxCode !== undefined ? { taxCode: input.taxCode.trim() || null } : {}),
        updatedAt: new Date()
      }
    });

    await this.createAuditEvent(this.prisma, {
      organizationId: existing.organizationId,
      actorUserId: null,
      entityName: "Supplier",
      entityId: updated.id,
      action: "SUPPLIER_UPDATED",
      beforePayload: { name: existing.name, phone: existing.phone, address: existing.address },
      afterPayload: { name: updated.name, phone: updated.phone, address: updated.address }
    });

    return {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      traderType: updated.source_record_id || "REGULAR",
      phone: updated.phone || undefined,
      address: updated.address || undefined,
      vehiclePlate: updated.short_name || undefined
    };
  }

  async deleteSupplier(id: string) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException("Không tìm thấy thương lái / đối tác.");
    }
    const lineCount = await this.prisma.voucherLine.count({ where: { supplier_id: id } });
    if (lineCount > 0) {
      throw new BadRequestException(
        `Không thể xóa "${existing.name}" vì đã phát sinh ${lineCount} dòng chứng từ kế toán. Hãy chỉnh sửa thông tin thay vì xóa.`
      );
    }
    await this.prisma.supplier.delete({ where: { id } });
    await this.createAuditEvent(this.prisma, {
      organizationId: existing.organizationId,
      actorUserId: null,
      entityName: "Supplier",
      entityId: id,
      action: "SUPPLIER_DELETED",
      beforePayload: { code: existing.code, name: existing.name, phone: existing.phone }
    });
    return { deleted: true, id };
  }

  listModules() {
    return workitModules;
  }

  getModule(moduleKey: ModuleKey) {
    const module = workitModules.find((item) => item.key === moduleKey);
    if (!module) {
      throw new NotFoundException(`Module ${moduleKey} not found`);
    }

    return module;
  }

  listVouchers(query?: { q?: string; status?: string }) {
    return journalVouchers.filter((voucher) => {
      const search = query?.q?.toLowerCase();
      const matchesSearch = !search || [voucher.voucherNo, voucher.content, voucher.counterpartyName]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(search));
      const matchesStatus = !query?.status || voucher.status === query.status;
      return matchesSearch && matchesStatus;
    });
  }

  getVoucher(id: string) {
    const voucher = journalVouchers.find((item) => item.id === id);
    if (!voucher) {
      throw new NotFoundException(`Voucher ${id} not found`);
    }

    return voucher;
  }

  createVoucher(input: CreateVoucherInput) {
    const now = new Date().toISOString();
    return {
      ...input,
      id: `voucher-${Date.now()}`,
      lines: input.lines.map((line, index) => ({
        ...line,
        id: `line-${Date.now()}-${index}`
      })),
      updatedAt: now
    };
  }

  private resolveTaxComplianceStatus(
    voucherType: string,
    linkedInvoice?: { voucherType: string; doc_type: string | null; total_credit?: any; total_debit?: any }
  ): "COMPLIANT_NON_CASH" | "WARNING_CASH_ON_VAT" | "VALID_SLIP_PAYMENT" | "STANDALONE" {
    if (!linkedInvoice) return "STANDALONE";
    const isVatInput = linkedInvoice.voucherType === "HDM" || linkedInvoice.doc_type === "VAT_INVOICE";
    const invoiceTotal = Number(linkedInvoice.total_credit || linkedInvoice.total_debit || 0);
    // Điều 26 NĐ 181/2025/NĐ-CP (hiệu lực 01/07/2025): HĐ VAT đầu vào >= 5.000.000đ bắt buộc thanh toán không dùng tiền mặt
    if (linkedInvoice.voucherType === "HDM" && voucherType === "PC" && invoiceTotal >= 5_000_000) {
      return "WARNING_CASH_ON_VAT";
    }
    if (isVatInput && (voucherType === "BN" || voucherType === "BC")) {
      return "COMPLIANT_NON_CASH";
    }
    if (linkedInvoice.voucherType === "HDM" && voucherType === "PC" && invoiceTotal < 5_000_000) {
      return "VALID_SLIP_PAYMENT";
    }
    if (linkedInvoice.voucherType === "PNK" || linkedInvoice.voucherType === "HDB") {
      return "VALID_SLIP_PAYMENT";
    }
    return "STANDALONE";
  }

  async listCashVouchers(query?: {
    q?: string;
    status?: string;
    type?: CashVoucherType;
    sourceModule?: "PURCHASING" | "SALES" | "STANDALONE";
    taxCompliance?: string;
    fromDate?: string;
    toDate?: string;
  }) {
    const context = await this.ensureDefaultContext();
    const search = query?.q?.trim();
    const dateFilter: Prisma.DateTimeFilter = {};
    if (query?.fromDate) dateFilter.gte = new Date(`${query.fromDate}T00:00:00.000Z`);
    if (query?.toDate) dateFilter.lte = new Date(`${query.toDate}T23:59:59.999Z`);

    const vouchers = await this.prisma.voucher.findMany({
      where: {
        organizationId: context.organization.id,
        voucherType: query?.type ? query.type : { in: CASH_VOUCHER_TYPES },
        status: query?.status,
        ...(query?.fromDate || query?.toDate ? { voucherDate: dateFilter } : {}),
        ...(search ? {
          OR: [
            { voucherNo: { contains: search } },
            { description: { contains: search } },
            { reference_invoice_no: { contains: search } },
            { supplier_name: { contains: search } },
            { tax_code: { contains: search } }
          ]
        } : {})
      },
      include: this.cashVoucherInclude,
      orderBy: [
        { voucherDate: "desc" },
        { createdAt: "desc" }
      ]
    });

    const refNos = Array.from(
      new Set(vouchers.map((v) => v.reference_invoice_no).filter((x): x is string => Boolean(x)))
    );

    const linkedInvoices = refNos.length > 0
      ? await this.prisma.voucher.findMany({
          where: {
            organizationId: context.organization.id,
            voucherType: { in: ["HDM", "PNK", "HDB"] },
            voucherNo: { in: refNos }
          },
          select: {
            id: true,
            voucherType: true,
            voucherNo: true,
            voucherDate: true,
            doc_type: true,
            invoice_series: true,
            tax_code: true,
            supplier_name: true,
            total_debit: true,
            total_credit: true
          }
        })
      : [];

    const invoiceByNo = new Map(linkedInvoices.map((inv) => [inv.voucherNo, inv]));

    let mapped = vouchers.map((voucher) => {
      const base = this.mapVoucherRecord(voucher);
      const linked = voucher.reference_invoice_no ? invoiceByNo.get(voucher.reference_invoice_no) : undefined;
      const sourceModule: "PURCHASING" | "SALES" | "STANDALONE" = linked
        ? linked.voucherType === "HDB"
          ? "SALES"
          : "PURCHASING"
        : "STANDALONE";

      return {
        ...base,
        counterpartyName: base.counterpartyName || linked?.supplier_name || undefined,
        taxCode: base.taxCode || linked?.tax_code || undefined,
        invoiceSeries: base.invoiceSeries || linked?.invoice_series || undefined,
        sourceModule,
        sourceDocType: (linked?.doc_type as "VAT_INVOICE" | "PURCHASE_SLIP" | "SALES_RECEIPT" | null) ?? null,
        sourceVoucherId: linked?.id,
        sourceVoucherType: linked?.voucherType,
        invoiceTotalAmount: linked ? Number(linked.total_credit || linked.total_debit || 0) : undefined,
        invoiceDate: linked ? linked.voucherDate.toISOString().slice(0, 10) : undefined,
        taxComplianceStatus: this.resolveTaxComplianceStatus(voucher.voucherType, linked)
      };
    });

    if (query?.sourceModule) {
      mapped = mapped.filter((item) => item.sourceModule === query.sourceModule);
    }
    if (query?.taxCompliance && query.taxCompliance !== "ALL") {
      mapped = mapped.filter((item) => item.taxComplianceStatus === query.taxCompliance);
    }

    return mapped;
  }

  async listUnpaidInvoicesForCash(direction?: "IN" | "OUT") {
    const context = await this.ensureDefaultContext();
    const targetTypes =
      direction === "IN"
        ? ["HDM", "PNK"]
        : direction === "OUT"
          ? ["HDB"]
          : ["HDM", "PNK", "HDB"];

    const invoices = await this.prisma.voucher.findMany({
      where: {
        organizationId: context.organization.id,
        voucherType: { in: targetTypes }
      },
      select: {
        id: true,
        voucherType: true,
        voucherNo: true,
        voucherDate: true,
        due_date: true,
        doc_type: true,
        invoice_series: true,
        tax_code: true,
        supplier_name: true,
        description: true,
        total_debit: true,
        total_credit: true
      },
      orderBy: { voucherDate: "desc" }
    });

    const voucherNos = invoices.map((i) => i.voucherNo);
    const payments = voucherNos.length > 0
      ? await this.prisma.voucher.findMany({
          where: {
            organizationId: context.organization.id,
            voucherType: { in: CASH_VOUCHER_TYPES },
            reference_invoice_no: { in: voucherNos }
          },
          select: {
            reference_invoice_no: true,
            total_debit: true,
            total_credit: true
          }
        })
      : [];

    const paidByNo = new Map<string, number>();
    for (const p of payments) {
      if (!p.reference_invoice_no) continue;
      const cur = paidByNo.get(p.reference_invoice_no) || 0;
      paidByNo.set(p.reference_invoice_no, cur + Number(p.total_debit || p.total_credit || 0));
    }

    return invoices
      .map((inv) => {
        const totalAmount = Number(inv.total_credit || inv.total_debit || 0);
        const paidAmount = paidByNo.get(inv.voucherNo) || 0;
        const remainingAmount = Math.max(0, totalAmount - paidAmount);
        const isSales = inv.voucherType === "HDB";
        const isVatInvoice = inv.voucherType === "HDM" || inv.doc_type === "VAT_INVOICE";
        return {
          id: inv.id,
          direction: isSales ? ("OUT" as const) : ("IN" as const),
          voucherType: inv.voucherType,
          voucherNo: inv.voucherNo,
          voucherDate: inv.voucherDate.toISOString().slice(0, 10),
          dueDate: inv.due_date ? inv.due_date.toISOString().slice(0, 10) : undefined,
          docType: inv.doc_type || (isSales ? "SALES_RECEIPT" : "PURCHASE_SLIP"),
          invoiceSeries: inv.invoice_series || undefined,
          taxCode: inv.tax_code || undefined,
          counterpartyName: inv.supplier_name || (isSales ? "Khách lẻ" : "Thương lái / NCC"),
          description: inv.description || "",
          totalAmount,
          paidAmount,
          remainingAmount,
          requiresNonCashForTax: inv.voucherType === "HDM" && isVatInvoice && totalAmount >= 5_000_000,
          recommendedVoucherType: isSales
            ? isVatInvoice
              ? "BC"
              : "PT"
            : isVatInvoice
              ? "BN"
              : "PC"
        };
      })
      .filter((inv) => inv.remainingAmount > 0);
  }

  async exportCashTaxLedgerCsv(query?: {
    q?: string;
    type?: CashVoucherType;
    sourceModule?: "PURCHASING" | "SALES" | "STANDALONE";
    taxCompliance?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<{ fileName: string; content: string }> {
    const items = await this.listCashVouchers(query);
    const escapeCsv = (val: unknown) => {
      const str = val === null || val === undefined ? "" : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };
    const complianceLabel = (status?: string) => {
      switch (status) {
        case "COMPLIANT_NON_CASH":
          return "Hợp lệ Thuế (UNC Ngân hàng)";
        case "WARNING_CASH_ON_VAT":
          return "CẢNH BÁO THUẾ: Chi tiền mặt cho HĐ VAT";
        case "VALID_SLIP_PAYMENT":
          return "Hợp lệ (Bảng kê / Bán lẻ)";
        default:
          return "Thu chi nội bộ ngoài HĐ";
      }
    };
    const sourceLabel = (src?: string) => {
      if (src === "PURCHASING") return "HĐ Đầu vào / Thu mua";
      if (src === "SALES") return "HĐ Đầu ra / Bán hàng";
      return "Ngoài hóa đơn";
    };

    const header = [
      "Ngày chứng từ",
      "Số chứng từ",
      "Loại (PT/PC/BC/BN)",
      "Kênh thanh toán",
      "Sổ quỹ / TK Ngân hàng",
      "Nguồn đồng bộ",
      "Số hóa đơn gốc",
      "Ký hiệu HĐ",
      "MST đối tác",
      "Tên đối tượng",
      "Diễn giải",
      "TK Nợ",
      "TK Có",
      "Số tiền (VNĐ)",
      "Trạng thái tuân thủ Thuế"
    ].join(",");

    const rows = items.map((item) => {
      const firstLine = item.lines?.[0];
      return [
        escapeCsv(item.voucherDate),
        escapeCsv(item.voucherNo),
        escapeCsv(item.voucherType),
        escapeCsv(item.paymentChannel === "bank" ? "Ngân hàng" : "Tiền mặt"),
        escapeCsv(item.bankAccountCode || item.cashBookCode || ""),
        escapeCsv(sourceLabel(item.sourceModule)),
        escapeCsv(item.referenceInvoiceNo || ""),
        escapeCsv(item.invoiceSeries || ""),
        escapeCsv(item.taxCode || ""),
        escapeCsv(item.counterpartyName || ""),
        escapeCsv(item.content || ""),
        escapeCsv(firstLine?.debitAccount || ""),
        escapeCsv(firstLine?.creditAccount || ""),
        escapeCsv(item.amount),
        escapeCsv(complianceLabel(item.taxComplianceStatus))
      ].join(",");
    });

    const dateTag = new Date().toISOString().slice(0, 10);
    return {
      fileName: `so-thu-chi-thue-${dateTag}.csv`,
      content: "\uFEFF" + [header, ...rows].join("\r\n")
    };
  }

  async getCashVoucher(id: string) {
    const context = await this.ensureDefaultContext();
    const voucher = await this.prisma.voucher.findFirst({
      where: {
        id,
        organizationId: context.organization.id,
        voucherType: { in: CASH_VOUCHER_TYPES }
      },
      include: this.cashVoucherInclude
    });

    if (!voucher) {
      throw new NotFoundException(`Cash voucher ${id} not found`);
    }

    return this.mapVoucherRecord(voucher);
  }

  async createCashVoucher(input: CreateCashVoucherInput) {
    this.validateCashVoucher(input);
    this.validateHeaderMatchesLines(input.amount, input.lines);
    const context = await this.ensureDefaultContext(input.createdBy);

    const voucher = await this.prisma.$transaction(async (tx) => {
      const cashBookId = input.paymentChannel === "cash"
        ? await this.ensureCashBook(tx, context.organization.id, input.cashBookCode!)
        : null;
      const bankAccountId = input.paymentChannel === "bank"
        ? await this.ensureBankAccount(tx, context.organization.id, input.bankAccountCode!, context.organization.name)
        : null;
      const counterparty = await this.ensureCounterparty(tx, context.organization.id, input);

      const linkedInvoice = input.referenceInvoiceNo
        ? await tx.voucher.findFirst({
            where: {
              organizationId: context.organization.id,
              voucherType: { in: ["HDM", "PNK", "HDB"] },
              voucherNo: input.referenceInvoiceNo
            }
          })
        : null;

      const created = await tx.voucher.create({
        data: {
          id: randomUUID(),
          organizationId: context.organization.id,
          voucherType: input.voucherType,
          voucherNo: input.voucherNo,
          voucherDate: new Date(input.voucherDate),
          posting_date: new Date(input.voucherDate),
          currencyCode: input.currency,
          exchange_rate: 1,
          status: input.status,
          approval_status: this.mapApprovalStatus(input.status),
          description: input.content,
          payment_channel: input.paymentChannel === "cash" ? PaymentChannel.cash : PaymentChannel.bank,
          cash_book_id: cashBookId,
          bank_account_id: bankAccountId,
          counterparty_type: counterparty.type,
          reference_invoice_no: input.referenceInvoiceNo,
          supplier_name: input.counterpartyName || linkedInvoice?.supplier_name || null,
          tax_code: linkedInvoice?.tax_code || null,
          invoice_series: linkedInvoice?.invoice_series || null,
          matched_amount: 0,
          reconciliation_status: input.paymentChannel === "bank" ? MatchingStatus.unmatched : MatchingStatus.matched,
          total_debit: input.amount,
          total_credit: input.amount,
          createdBy: context.user.id,
          updated_by: context.user.id,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });

      if (linkedInvoice) {
        await tx.voucher.update({
          where: { id: linkedInvoice.id },
          data: {
            matched_amount: { increment: input.amount },
            status: "posted"
          }
        });
      }

      await tx.voucherLine.createMany({
        data: await this.buildVoucherLineRows(tx, context.organization.id, created.id, input.lines, {
          customerId: counterparty.customerId,
          supplierId: counterparty.supplierId,
          bankAccountId
        })
      });

      await this.ensureApprovalInstance(tx, context.organization.id, created.id, input.voucherType);
      await this.createAuditEvent(tx, {
        organizationId: context.organization.id,
        actorUserId: context.user.id,
        entityName: "cash_voucher",
        entityId: created.id,
        action: "cash_voucher_created",
        afterPayload: {
          voucherNo: created.voucherNo,
          voucherType: created.voucherType,
          amount: input.amount
        }
      });

      return tx.voucher.findUniqueOrThrow({
        where: { id: created.id },
        include: this.cashVoucherInclude
      });
    });

    return this.mapVoucherRecord(voucher);
  }

  async updateCashVoucher(id: string, input: Partial<CreateCashVoucherInput>) {
    const current = await this.getCashVoucher(id);
    const merged: CreateCashVoucherInput = {
      ...current,
      ...input,
      voucherType: (input.voucherType ?? current.voucherType) as CashVoucherType,
      paymentChannel: input.paymentChannel ?? current.paymentChannel ?? "cash",
      lines: input.lines ?? current.lines
    };

    this.validateCashVoucher(merged);
    this.validateHeaderMatchesLines(merged.amount, merged.lines);
    const context = await this.ensureDefaultContext(merged.createdBy);

    const voucher = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.voucher.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException(`Cash voucher ${id} not found`);
      }

      const cashBookId = merged.paymentChannel === "cash"
        ? await this.ensureCashBook(tx, context.organization.id, merged.cashBookCode!)
        : null;
      const bankAccountId = merged.paymentChannel === "bank"
        ? await this.ensureBankAccount(tx, context.organization.id, merged.bankAccountCode!, context.organization.name)
        : null;
      const counterparty = await this.ensureCounterparty(tx, context.organization.id, merged);

      await tx.voucherLine.deleteMany({ where: { voucherId: id } });

      await tx.voucher.update({
        where: { id },
        data: {
          voucherType: merged.voucherType,
          voucherNo: merged.voucherNo,
          voucherDate: new Date(merged.voucherDate),
          posting_date: new Date(merged.voucherDate),
          currencyCode: merged.currency,
          status: merged.status,
          approval_status: this.mapApprovalStatus(merged.status),
          description: merged.content,
          payment_channel: merged.paymentChannel === "cash" ? PaymentChannel.cash : PaymentChannel.bank,
          cash_book_id: cashBookId,
          bank_account_id: bankAccountId,
          counterparty_type: counterparty.type,
          reference_invoice_no: merged.referenceInvoiceNo,
          total_debit: merged.amount,
          total_credit: merged.amount,
          updated_by: context.user.id,
          updatedAt: new Date()
        }
      });

      await tx.voucherLine.createMany({
        data: await this.buildVoucherLineRows(tx, context.organization.id, id, merged.lines, {
          customerId: counterparty.customerId,
          supplierId: counterparty.supplierId,
          bankAccountId
        })
      });

      await this.createAuditEvent(tx, {
        organizationId: context.organization.id,
        actorUserId: context.user.id,
        entityName: "cash_voucher",
        entityId: id,
        action: "cash_voucher_updated",
        beforePayload: {
          voucherNo: existing.voucherNo,
          voucherType: existing.voucherType
        },
        afterPayload: {
          voucherNo: merged.voucherNo,
          voucherType: merged.voucherType,
          amount: merged.amount
        }
      });

      return tx.voucher.findUniqueOrThrow({
        where: { id },
        include: this.cashVoucherInclude
      });
    });

    return this.mapVoucherRecord(voucher);
  }

  async getCashDashboard() {
    const context = await this.ensureDefaultContext();
    const [vouchers, pendingApprovals, unmatchedStatements, vatInputInvoices, allInvoices, allPayments] = await Promise.all([
      this.prisma.voucher.groupBy({
        by: ["voucherType"],
        where: {
          organizationId: context.organization.id,
          voucherType: { in: [...CASH_VOUCHER_TYPES, "GOP_VON", "BC_VON"] }
        },
        orderBy: {
          voucherType: "asc"
        },
        _count: true,
        _sum: { total_debit: true }
      }),
      this.prisma.approvalInstance.count({
        where: {
          organization_id: context.organization.id,
          document_type: "cash_voucher",
          status: "pending"
        }
      }),
      this.prisma.bankStatementLine.count({
        where: {
          bank_statements: {
            organizationId: context.organization.id
          },
          matched_status: {
            in: [MatchingStatus.unmatched, MatchingStatus.partial]
          }
        }
      }),
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: "HDM"
        },
        select: { voucherNo: true, total_credit: true }
      }),
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: { in: ["HDM", "PNK", "HDB"] }
        },
        select: { voucherType: true, voucherNo: true, total_credit: true, total_debit: true }
      }),
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: { in: CASH_VOUCHER_TYPES },
          reference_invoice_no: { not: null }
        },
        select: { voucherType: true, reference_invoice_no: true, total_debit: true, total_credit: true }
      })
    ]);

    const sumByType = (type: string) =>
      Number(vouchers.find((item) => item.voucherType === type)?._sum?.total_debit ?? 0);
    const countByType = (type: string) =>
      vouchers.find((item) => item.voucherType === type)?._count ?? 0;

    const cashCapitalIn = sumByType("GOP_VON");
    const bankCapitalIn = sumByType("BC_VON");
    const cashBalance = sumByType("PT") + cashCapitalIn - sumByType("PC");
    const bankBalance = sumByType("BC") + bankCapitalIn - sumByType("BN");

    // Compute VAT input compliance & unpaid invoice counts
    const paymentsByRef = new Map<string, Array<{ voucherType: string; amount: number }>>();
    for (const p of allPayments) {
      if (!p.reference_invoice_no) continue;
      const arr = paymentsByRef.get(p.reference_invoice_no) || [];
      arr.push({ voucherType: p.voucherType, amount: Number(p.total_debit || p.total_credit || 0) });
      paymentsByRef.set(p.reference_invoice_no, arr);
    }

    let vatInputPaidByBank = 0;
    let vatInputPaidByCashWarning = 0;
    let vatInputUnpaid = 0;
    for (const hdm of vatInputInvoices) {
      const pays = paymentsByRef.get(hdm.voucherNo) || [];
      const hdmTotal = Number(hdm.total_credit || 0);
      if (pays.some((p) => p.voucherType === "PC") && hdmTotal >= 5_000_000) {
        vatInputPaidByCashWarning += 1;
      } else if (pays.some((p) => p.voucherType === "BN") || (pays.some((p) => p.voucherType === "PC") && hdmTotal < 5_000_000)) {
        vatInputPaidByBank += 1;
      } else {
        vatInputUnpaid += 1;
      }
    }

    let unpaidPayablesCount = 0;
    let unpaidPayablesAmount = 0;
    let unpaidReceivablesCount = 0;
    let unpaidReceivablesAmount = 0;
    for (const inv of allInvoices) {
      const total = Number(inv.total_credit || inv.total_debit || 0);
      const paid = (paymentsByRef.get(inv.voucherNo) || []).reduce((s, p) => s + p.amount, 0);
      const rem = Math.max(0, total - paid);
      if (rem > 0) {
        if (inv.voucherType === "HDB") {
          unpaidReceivablesCount += 1;
          unpaidReceivablesAmount += rem;
        } else {
          unpaidPayablesCount += 1;
          unpaidPayablesAmount += rem;
        }
      }
    }

    const metrics = [
      {
        label: "Số dư quỹ tiền mặt",
        value: this.formatCompactCurrency(cashBalance),
        hint: `${countByType("PT")} PT / ${countByType("PC")} PC${cashCapitalIn > 0 ? ` (+${this.formatCompactCurrency(cashCapitalIn)} vốn)` : ""}`,
        tone: cashBalance >= 0 ? "green" : "red"
      },
      {
        label: "Số dư tiền gửi NH",
        value: this.formatCompactCurrency(bankBalance),
        hint: `${countByType("BC")} BC / ${countByType("BN")} BN${bankCapitalIn > 0 ? ` (+${this.formatCompactCurrency(bankCapitalIn)} vốn)` : ""}`,
        tone: "blue"
      },
      {
        label: "Hồ sơ Thuế GTGT (HDM)",
        value: `${vatInputPaidByBank}/${vatInputInvoices.length} HĐ có UNC`,
        hint: vatInputPaidByCashWarning > 0
          ? `${vatInputPaidByCashWarning} HĐ chi tiền mặt (Cảnh báo)`
          : `${vatInputUnpaid} HĐ VAT chưa thanh toán`,
        tone: vatInputPaidByCashWarning > 0 ? "red" : "amber"
      },
      {
        label: "HĐ chờ thanh toán",
        value: `${unpaidPayablesCount + unpaidReceivablesCount} HĐ`,
        hint: `${unpaidPayablesCount} Đầu vào / ${unpaidReceivablesCount} Đầu ra`,
        tone: "amber"
      }
    ] as typeof cashDashboardMetrics;

    return {
      metrics,
      rawCashBalance: cashBalance,
      rawBankBalance: bankBalance,
      cashInTotal: sumByType("PT"),
      cashOutTotal: sumByType("PC"),
      bankInTotal: sumByType("BC"),
      bankOutTotal: sumByType("BN"),
      cashCapitalIn,
      bankCapitalIn,
      vouchersByType: CASH_VOUCHER_TYPES.map((type) => ({
        type,
        count: countByType(type)
      })),
      taxCompliance: {
        totalVatInputInvoices: vatInputInvoices.length,
        vatInputPaidByBank,
        vatInputPaidByCashWarning,
        vatInputUnpaid,
        unpaidPayablesCount,
        unpaidPayablesAmount,
        unpaidReceivablesCount,
        unpaidReceivablesAmount
      },
      unmatchedStatements,
      pendingApprovals
    };
  }

  async listBankStatements() {
    const context = await this.ensureDefaultContext();
    const statements = await this.prisma.bankStatement.findMany({
      where: { organizationId: context.organization.id },
      include: {
        bank_statement_lines: {
          orderBy: { lineNo: "asc" }
        },
        bank_accounts: true
      },
      orderBy: {
        importedAt: "desc"
      }
    });

    return statements.map((statement) => this.mapBankStatementRecord(statement));
  }

  async importBankStatement(input: ImportBankStatementInput) {
    const context = await this.ensureDefaultContext();

    const statement = await this.prisma.$transaction(async (tx) => {
      const bankAccountId = await this.ensureBankAccount(tx, context.organization.id, input.bankAccountCode, context.organization.name);

      const created = await tx.bankStatement.create({
        data: {
          id: randomUUID(),
          organizationId: context.organization.id,
          bank_account_id: bankAccountId,
          statementNo: input.statementNo,
          statementDate: new Date(input.statementDate),
          openingBalance: input.openingBalance,
          closingBalance: input.closingBalance,
          source_file_name: input.sourceName ?? "manual-import",
          source_file_hash: null,
          status: "imported",
          importedAt: new Date()
        }
      });

      await tx.bankStatementLine.createMany({
        data: input.lines.map((line, index) => ({
          id: randomUUID(),
          statement_id: created.id,
          lineNo: index + 1,
          value_date: line.transactionDate ? new Date(line.transactionDate) : null,
          transactionDate: line.transactionDate ? new Date(line.transactionDate) : null,
          description: line.description,
          referenceNo: line.referenceNo,
          debitAmount: line.debitAmount,
          creditAmount: line.creditAmount,
          balance_after: null,
          matched_status: MatchingStatus.unmatched
        }))
      });

      await this.createAuditEvent(tx, {
        organizationId: context.organization.id,
        actorUserId: context.user.id,
        entityName: "bank_statement",
        entityId: created.id,
        action: "bank_statement_imported",
        afterPayload: {
          statementNo: input.statementNo,
          lineCount: input.lines.length
        }
      });

      return tx.bankStatement.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          bank_statement_lines: { orderBy: { lineNo: "asc" } },
          bank_accounts: true
        }
      });
    });

    return this.mapBankStatementRecord(statement);
  }

  async getReconciliation() {
    const context = await this.ensureDefaultContext();
    const [vouchers, lines] = await this.prisma.$transaction([
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: { in: ["BN", "BC"] },
          reconciliation_status: {
            in: [MatchingStatus.unmatched, MatchingStatus.partial]
          }
        },
        include: this.cashVoucherInclude,
        orderBy: { voucherDate: "desc" }
      }),
      this.prisma.bankStatementLine.findMany({
        where: {
          matched_status: {
            in: [MatchingStatus.unmatched, MatchingStatus.partial]
          },
          bank_statements: {
            organizationId: context.organization.id
          }
        },
        include: {
          bank_reconciliation_matches: true,
          bank_statements: {
            include: {
              bank_accounts: true
            }
          }
        },
        orderBy: { transactionDate: "desc" }
      })
    ]);

    return {
      vouchers: vouchers.map((voucher) => {
        const mapped = this.mapVoucherRecord(voucher);
        return {
          id: `recon-${mapped.id}`,
          voucherId: mapped.id,
          voucherType: mapped.voucherType as CashVoucherType,
          voucherNo: mapped.voucherNo,
          transactionDate: mapped.voucherDate,
          counterpartyName: mapped.counterpartyName,
          description: mapped.content,
          amount: mapped.amount - (mapped.matchedAmount ?? 0),
          bankAccountCode: mapped.bankAccountCode,
          matchingStatus: mapped.reconciliationStatus ?? "unmatched"
        };
      }),
      statements: lines.map((line) => ({
        id: `recon-line-${line.id}`,
        statementLineId: line.id,
        transactionDate: line.transactionDate?.toISOString().slice(0, 10) ?? line.value_date?.toISOString().slice(0, 10) ?? "",
        description: line.description,
        amount: Math.max(Number(line.debitAmount), Number(line.creditAmount)) - this.sumMatchedAmount(line.bank_reconciliation_matches),
        bankAccountCode: line.bank_statements.bank_accounts.account_no,
        matchingStatus: this.mapMatchingStatus(line.matched_status)
      }))
    };
  }

  async matchReconciliation(input: MatchReconciliationInput) {
    const context = await this.ensureDefaultContext();

    return this.prisma.$transaction(async (tx) => {
      const voucher = await tx.voucher.findUnique({
        where: { id: input.voucherId }
      });
      const statementLine = await tx.bankStatementLine.findUnique({
        where: { id: input.bankStatementLineId },
        include: { bank_reconciliation_matches: true }
      });

      if (!voucher || !statementLine) {
        throw new NotFoundException("Voucher or statement line not found");
      }

      const voucherRemaining = Number(voucher.total_debit) - Number(voucher.matched_amount);
      const statementMatched = this.sumMatchedAmount(statementLine.bank_reconciliation_matches);
      const statementRemaining = Math.max(Number(statementLine.debitAmount), Number(statementLine.creditAmount)) - statementMatched;

      if (input.matchedAmount > voucherRemaining) {
        throw new BadRequestException("Matched amount exceeds remaining voucher amount");
      }

      if (input.matchedAmount > statementRemaining) {
        throw new BadRequestException("Matched amount exceeds remaining statement amount");
      }

      const match = await tx.bankReconciliationMatch.create({
        data: {
          id: randomUUID(),
          statement_line_id: statementLine.id,
          voucherId: voucher.id,
          matchedAmount: input.matchedAmount,
          matchedBy: context.user.id,
          matchedAt: new Date(),
          note: input.note
        }
      });

      await this.refreshVoucherReconciliation(tx, voucher.id);
      await this.refreshStatementLineStatus(tx, statementLine.id);
      await this.createAuditEvent(tx, {
        organizationId: voucher.organizationId,
        actorUserId: context.user.id,
        entityName: "bank_reconciliation_match",
        entityId: match.id,
        action: "reconciliation_matched",
        afterPayload: {
          voucherId: voucher.id,
          statementLineId: statementLine.id,
          matchedAmount: input.matchedAmount
        }
      });

      return {
        id: match.id,
        voucherId: match.voucherId,
        bankStatementLineId: match.statement_line_id,
        matchedAmount: Number(match.matchedAmount),
        status: "matched"
      };
    });
  }

  async unmatchReconciliation(input: { matchId: string; reason?: string }) {
    const context = await this.ensureDefaultContext();

    return this.prisma.$transaction(async (tx) => {
      const match = await tx.bankReconciliationMatch.findUnique({
        where: { id: input.matchId }
      });

      if (!match) {
        throw new NotFoundException(`Match ${input.matchId} not found`);
      }

      await tx.bankReconciliationMatch.delete({
        where: { id: input.matchId }
      });

      await this.refreshVoucherReconciliation(tx, match.voucherId);
      await this.refreshStatementLineStatus(tx, match.statement_line_id);
      await this.createAuditEvent(tx, {
        organizationId: context.organization.id,
        actorUserId: context.user.id,
        entityName: "bank_reconciliation_match",
        entityId: input.matchId,
        action: "reconciliation_unmatched",
        beforePayload: {
          voucherId: match.voucherId,
          statementLineId: match.statement_line_id,
          matchedAmount: Number(match.matchedAmount)
        },
        afterPayload: {
          reason: input.reason ?? null
        }
      });

      return {
        matchId: input.matchId,
        status: "unmatched",
        reason: input.reason ?? null
      };
    });
  }

  listApprovals() {
    return approvalItems;
  }

  getSyncStatus() {
    return {
      mode: process.env.WORKIT_SYNC_MODE ?? "read_only",
      source: "WORKIT",
      lastSyncedAt: null,
      entities: ["accounts", "customers", "suppliers", "vouchers", "ledger_entries", ...workitSyncContracts.map((item) => item.entity)],
      safety: "read_only_until_writeback_contract_is_approved"
    };
  }

  getCashSyncContract() {
    return {
      source: "WORKIT",
      mode: "read_only",
      entities: workitSyncContracts,
      idempotency: "source id + checksum",
      flow: [
        "fetch updated records by updated_since",
        "persist raw payload",
        "map source ids to local vouchers or statements",
        "mark sync status and conflicts"
      ]
    };
  }

  getJobQueues() {
    return [
      { name: "workit-sync", status: "configured", driver: "BullMQ + Redis" },
      { name: "report-snapshots", status: "configured", driver: "BullMQ + Redis" },
      { name: "ai-assistance", status: "configured", driver: "BullMQ + Redis" }
    ];
  }

  private readonly cashVoucherInclude = {
    lines: {
      include: {
        accounts: true,
        customers: true,
        suppliers: true
      },
      orderBy: { lineNo: "asc" as const }
    },
    cashBook: true,
    bank_accounts: true,
    reconciliationMatches: true
  };

  private validateCashVoucher(input: Pick<CreateCashVoucherInput, "voucherType" | "paymentChannel" | "cashBookCode" | "bankAccountCode" | "lines">) {
    if ((input.voucherType === "PT" || input.voucherType === "PC") && input.paymentChannel !== "cash") {
      throw new BadRequestException("PT/PC must use cash payment channel");
    }

    if ((input.voucherType === "BN" || input.voucherType === "BC") && input.paymentChannel !== "bank") {
      throw new BadRequestException("BN/BC must use bank payment channel");
    }

    if (input.paymentChannel === "cash" && !input.cashBookCode) {
      throw new BadRequestException("Cash vouchers require cash book context");
    }

    if (input.paymentChannel === "bank" && !input.bankAccountCode) {
      throw new BadRequestException("Bank vouchers require bank account context");
    }

    if (!input.lines.length) {
      throw new BadRequestException("Voucher must contain at least one detail line");
    }
  }

  private validateHeaderMatchesLines(amount: number, lines: CashVoucherLineInput[]) {
    const total = lines.reduce((sum, line) => sum + line.amount, 0);
    if (Math.abs(total - amount) > 0.001) {
      throw new BadRequestException("Header amount must equal line amount total");
    }
  }

  private async ensureDefaultContext(username = "DEMO.TGD") {
    const now = Date.now();
    const cached = defaultContextCache.get(username);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    let organization = await this.prisma.organization.findFirst({
      orderBy: { createdAt: "asc" }
    });

    if (!organization) {
      organization = await this.prisma.organization.create({
        data: {
          id: randomUUID(),
          code: "DEMO",
          name: "Workit Demo Tenant",
          taxCode: "0100000000",
          baseCurrency: "VND",
          timezone: "Asia/Ho_Chi_Minh",
          status: "active",
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });
    }

    let user = await this.prisma.user.findFirst({
      where: {
        organizationId: organization.id,
        username
      }
    });

    if (!user) {
      try {
        user = await this.prisma.user.create({
          data: {
            id: randomUUID(),
            organizationId: organization.id,
            username,
            email: `${username.toLowerCase().replace(/[^a-z0-9]/g, "")}@demo.local`,
            fullName: username,
            passwordHash: null,
            status: "active",
            lastLoginAt: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        });
      } catch {
        user = await this.prisma.user.findFirstOrThrow({
          where: {
            organizationId: organization.id,
            username
          }
        });
      }
    }

    const result = { organization, user };
    defaultContextCache.set(username, { value: result, expiresAt: now + DEFAULT_CONTEXT_CACHE_TTL_MS });
    return result;
  }

  private async ensureCashBook(tx: Prisma.TransactionClient, organizationId: string, code: string) {
    const existing = await tx.cashBook.findFirst({
      where: {
        organizationId,
        code
      }
    });

    if (existing) {
      return existing.id;
    }

    const created = await tx.cashBook.create({
      data: {
        id: randomUUID(),
        organizationId,
        code,
        name: `Cash book ${code}`,
        currency_code: "VND",
        status: "active"
      }
    });

    return created.id;
  }

  private async ensureBankAccount(tx: Prisma.TransactionClient, organizationId: string, accountNo: string, accountHolder: string) {
    const bankAccountModel = (tx as unknown as { bank_accounts: any }).bank_accounts;
    const existing = await bankAccountModel.findFirst({
      where: {
        organization_id: organizationId,
        account_no: accountNo
      }
    });

    if (existing) {
      return existing.id as string;
    }

    let created;
    try {
      created = await bankAccountModel.create({
        data: {
          id: randomUUID(),
          organization_id: organizationId,
          bank_name: "Demo Bank",
          account_no: accountNo,
          account_holder: accountHolder,
          currency_code: "VND",
          branch_name: null,
          status: "active",
          source_system_id: null,
          source_record_id: null,
          source_updated_at: null,
          source_checksum: null,
          created_at: new Date(),
          updated_at: new Date()
        }
      });
    } catch {
      created = await bankAccountModel.findFirst({
        where: {
          organization_id: organizationId,
          account_no: accountNo
        }
      });
    }

    return created.id as string;
  }

  private async ensureCounterparty(tx: Prisma.TransactionClient, organizationId: string, input: CreateCashVoucherInput) {
    const type = this.resolveCounterpartyType(input);

    if (type === CounterpartyType.customer && input.counterpartyCode) {
      let customer = await tx.customer.findFirst({
        where: {
          organizationId,
          code: input.counterpartyCode
        }
      });

      if (!customer) {
        customer = await tx.customer.create({
          data: {
            id: randomUUID(),
            organizationId,
            code: input.counterpartyCode,
            name: input.counterpartyName ?? input.counterpartyCode,
            taxCode: null,
            short_name: null,
            phone: null,
            email: null,
            address: null,
            status: "active",
            source_system_id: null,
            source_record_id: null,
            source_updated_at: null,
            source_checksum: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        });
      }

      return { type, customerId: customer.id, supplierId: null };
    }

    if (type === CounterpartyType.supplier && input.counterpartyCode) {
      let supplier = await tx.supplier.findFirst({
        where: {
          organizationId,
          code: input.counterpartyCode
        }
      });

      if (!supplier) {
        supplier = await tx.supplier.create({
          data: {
            id: randomUUID(),
            organizationId,
            code: input.counterpartyCode,
            name: input.counterpartyName ?? input.counterpartyCode,
            taxCode: null,
            short_name: null,
            phone: null,
            email: null,
            address: null,
            status: "active",
            source_system_id: null,
            source_record_id: null,
            source_updated_at: null,
            source_checksum: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        });
      }

      return { type, customerId: null, supplierId: supplier.id };
    }

    return { type, customerId: null, supplierId: null };
  }

  private async ensureAccount(tx: Prisma.TransactionClient, organizationId: string, code: string) {
    const existing = await tx.account.findFirst({
      where: {
        organizationId,
        code
      }
    });

    if (existing) {
      return existing.id;
    }

    const accountGroup = this.resolveAccountGroup(code);
    const created = await tx.account.create({
      data: {
        id: randomUUID(),
        organizationId,
        code,
        name: `TK ${code}`,
        parentId: null,
        accountGroup,
        normalBalance: this.resolveNormalBalance(accountGroup),
        level: code.length > 3 ? 2 : 1,
        isPostable: true,
        isActive: true,
        allowsCounterparty: true,
        allowsContract: false,
        allowsItem: false,
        allowsWarehouse: false,
        allowsEmployee: false,
        effective_from: null,
        effective_to: null,
        source_system_id: null,
        source_record_id: null,
        source_updated_at: null,
        source_checksum: null,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });

    return created.id;
  }

  private async ensureAccountsBatch(
    tx: Prisma.TransactionClient,
    organizationId: string,
    codes: string[]
  ): Promise<Map<string, string>> {
    const uniqueCodes = Array.from(new Set(codes.filter(Boolean)));
    const result = new Map<string, string>();
    if (uniqueCodes.length === 0) return result;

    const existing = await tx.account.findMany({
      where: {
        organizationId,
        code: { in: uniqueCodes }
      },
      select: { id: true, code: true }
    });

    for (const acc of existing) {
      result.set(acc.code, acc.id);
    }

    const missingCodes = uniqueCodes.filter((c) => !result.has(c));
    if (missingCodes.length > 0) {
      const now = new Date();
      const toCreate = missingCodes.map((code) => {
        const id = randomUUID();
        const accountGroup = this.resolveAccountGroup(code);
        result.set(code, id);
        return {
          id,
          organizationId,
          code,
          name: `TK ${code}`,
          parentId: null,
          accountGroup,
          normalBalance: this.resolveNormalBalance(accountGroup),
          level: code.length > 3 ? 2 : 1,
          isPostable: true,
          isActive: true,
          allowsCounterparty: true,
          allowsContract: false,
          allowsItem: false,
          allowsWarehouse: false,
          allowsEmployee: false,
          effective_from: null,
          effective_to: null,
          source_system_id: null,
          source_record_id: null,
          source_updated_at: null,
          source_checksum: null,
          createdAt: now,
          updatedAt: now
        };
      });
      await tx.account.createMany({ data: toCreate, skipDuplicates: true });
    }

    return result;
  }

  private async ensureApprovalInstance(tx: Prisma.TransactionClient, organizationId: string, voucherId: string, voucherType: string) {
    const flowModel = (tx as unknown as { approval_flows: any }).approval_flows;
    let flow = await flowModel.findFirst({
      where: {
        organization_id: organizationId,
        document_type: "cash_voucher",
        name: "Cash approval default"
      }
    });

    if (!flow) {
      flow = await flowModel.create({
        data: {
          id: randomUUID(),
          organization_id: organizationId,
          document_type: "cash_voucher",
          name: "Cash approval default",
          is_active: true,
          created_at: new Date(),
          updated_at: new Date()
        }
      });
    }

    await tx.approvalInstance.upsert({
      where: {
        organization_id_document_type_document_id: {
          organization_id: organizationId,
          document_type: "cash_voucher",
          document_id: voucherId
        }
      },
      update: {
        status: "pending",
        current_step_no: 1
      },
      create: {
        id: randomUUID(),
        organization_id: organizationId,
        flow_id: flow.id,
        document_type: "cash_voucher",
        document_id: voucherId,
        status: voucherType === "PT" || voucherType === "PC" || voucherType === "BN" || voucherType === "BC" ? "pending" : "pending",
        current_step_no: 1,
        started_at: new Date(),
        completed_at: null,
        createdAt: new Date()
      }
    });
  }

  private async buildVoucherLineRows(
    tx: Prisma.TransactionClient,
    organizationId: string,
    voucherId: string,
    lines: CashVoucherLineInput[],
    context: { customerId: string | null; supplierId: string | null; bankAccountId: string | null; }
  ) {
    const rows = [];
    const accountMap = await this.ensureAccountsBatch(
      tx,
      organizationId,
      lines.flatMap((line) => [line.debitAccount, line.creditAccount])
    );
    for (const [index, line] of lines.entries()) {
      const debitAccountId = accountMap.get(line.debitAccount)!;
      const creditAccountId = accountMap.get(line.creditAccount)!;
      const lineNoBase = index * 2;
      rows.push(
        {
          id: randomUUID(),
          voucherId,
          lineNo: lineNoBase + 1,
          account_id: debitAccountId,
          customer_id: context.customerId,
          supplier_id: context.supplierId,
          employee_id: null,
          contract_id: null,
          cost_item_id: null,
          warehouse_id: null,
          bank_account_id: context.bankAccountId,
          item_id: null,
          debit_amount: line.amount,
          credit_amount: 0,
          quantity: null,
          unit_price: null,
          tax_rate: null,
          memo: line.description,
          created_at: new Date()
        },
        {
          id: randomUUID(),
          voucherId,
          lineNo: lineNoBase + 2,
          account_id: creditAccountId,
          customer_id: context.customerId,
          supplier_id: context.supplierId,
          employee_id: null,
          contract_id: null,
          cost_item_id: null,
          warehouse_id: null,
          bank_account_id: context.bankAccountId,
          item_id: null,
          debit_amount: 0,
          credit_amount: line.amount,
          quantity: null,
          unit_price: null,
          tax_rate: null,
          memo: line.description,
          created_at: new Date()
        }
      );
    }

    return rows;
  }

  private async refreshVoucherReconciliation(tx: Prisma.TransactionClient, voucherId: string) {
    const voucher = await tx.voucher.findUniqueOrThrow({
      where: { id: voucherId },
      include: { reconciliationMatches: true }
    });
    const matchedAmount = voucher.reconciliationMatches.reduce((sum, item) => sum + Number(item.matchedAmount), 0);
    const total = Number(voucher.total_debit);
    const status = matchedAmount <= 0
      ? MatchingStatus.unmatched
      : matchedAmount < total
        ? MatchingStatus.partial
        : MatchingStatus.matched;

    await tx.voucher.update({
      where: { id: voucherId },
      data: {
        matched_amount: matchedAmount,
        reconciliation_status: status
      }
    });
  }

  private async refreshStatementLineStatus(tx: Prisma.TransactionClient, statementLineId: string) {
    const line = await tx.bankStatementLine.findUniqueOrThrow({
      where: { id: statementLineId },
      include: { bank_reconciliation_matches: true }
    });
    const total = Math.max(Number(line.debitAmount), Number(line.creditAmount));
    const matchedAmount = this.sumMatchedAmount(line.bank_reconciliation_matches);
    const status = matchedAmount <= 0
      ? MatchingStatus.unmatched
      : matchedAmount < total
        ? MatchingStatus.partial
        : MatchingStatus.matched;

    await tx.bankStatementLine.update({
      where: { id: statementLineId },
      data: {
        matched_status: status
      }
    });
  }

  private async createAuditEvent(
    tx: Prisma.TransactionClient,
    input: {
      organizationId: string;
      actorUserId: string | null;
      entityName: string;
      entityId: string;
      action: string;
      beforePayload?: unknown;
      afterPayload?: unknown;
    }
  ) {
    await tx.auditEvent.create({
      data: {
        id: randomUUID(),
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        action: input.action,
        entityName: input.entityName,
        entityId: input.entityId,
        before_data: input.beforePayload ? JSON.stringify(input.beforePayload) : null,
        after_data: input.afterPayload ? JSON.stringify(input.afterPayload) : null,
        ipAddress: "127.0.0.1",
        user_agent: "codex-local",
        request_id: randomUUID(),
        createdAt: new Date()
      }
    });
  }

  private mapVoucherRecord(voucher: any): VoucherRecord {
    const sortedLines = [...voucher.lines].sort((a, b) => a.lineNo - b.lineNo);
    const logicalLines = [];
    for (let index = 0; index < sortedLines.length; index += 2) {
      const debitRow = sortedLines[index];
      const creditRow = sortedLines[index + 1];
      logicalLines.push({
        id: `logical-${debitRow?.id ?? index}`,
        debitAccount: debitRow?.accounts?.code ?? "",
        debitDimension1: debitRow?.customers?.code ?? debitRow?.suppliers?.code ?? undefined,
        creditAccount: creditRow?.accounts?.code ?? "",
        creditDimension1: creditRow?.customers?.code ?? creditRow?.suppliers?.code ?? undefined,
        amount: Number(debitRow?.debit_amount ?? creditRow?.credit_amount ?? 0),
        description: debitRow?.memo ?? creditRow?.memo ?? ""
      });
    }

    const firstCounterparty = sortedLines.find((line) => line.customers || line.suppliers);
    return {
      id: voucher.id,
      voucherType: voucher.voucherType,
      voucherNo: voucher.voucherNo,
      voucherDate: voucher.voucherDate.toISOString().slice(0, 10),
      currency: voucher.currencyCode,
      paymentChannel: voucher.payment_channel as "cash" | "bank" | undefined,
      bankAccountCode: voucher.bank_accounts?.account_no,
      cashBookCode: voucher.cashBook?.code,
      matchedAmount: Number(voucher.matched_amount ?? 0),
      reconciliationStatus: this.mapMatchingStatus(voucher.reconciliation_status),
      referenceInvoiceNo: voucher.reference_invoice_no ?? undefined,
      counterpartyCode: firstCounterparty?.customers?.code ?? firstCounterparty?.suppliers?.code ?? undefined,
      counterpartyName: firstCounterparty?.customers?.name ?? firstCounterparty?.suppliers?.name ?? voucher.supplier_name ?? undefined,
      taxCode: voucher.tax_code ?? undefined,
      invoiceSeries: voucher.invoice_series ?? undefined,
      content: voucher.description ?? "",
      amount: Number(voucher.total_debit),
      status: voucher.status,
      createdBy: voucher.users_vouchers_created_byTousers?.username ?? "DEMO.TGD",
      updatedAt: voucher.updatedAt.toISOString(),
      lines: logicalLines
    };
  }

  private mapBankStatementRecord(statement: any): BankStatementRecord {
    return {
      id: statement.id,
      bankAccountCode: statement.bank_accounts.account_no,
      statementNo: statement.statementNo ?? "",
      statementDate: statement.statementDate.toISOString().slice(0, 10),
      openingBalance: Number(statement.openingBalance),
      closingBalance: Number(statement.closingBalance),
      importedAt: statement.importedAt.toISOString(),
      lineCount: statement.bank_statement_lines.length,
      sourceName: statement.source_file_name ?? "manual-import",
      lines: statement.bank_statement_lines.map((line: any) => ({
        id: line.id,
        lineNo: line.lineNo,
        transactionDate: line.transactionDate?.toISOString().slice(0, 10) ?? line.value_date?.toISOString().slice(0, 10) ?? "",
        description: line.description,
        debitAmount: Number(line.debitAmount),
        creditAmount: Number(line.creditAmount),
        runningBalance: Number(line.balance_after ?? 0),
        referenceNo: line.referenceNo ?? undefined,
        matchingStatus: this.mapMatchingStatus(line.matched_status)
      }))
    };
  }

  private resolveCounterpartyType(input: { voucherType: CashVoucherType; counterpartyType?: string }) {
    if (input.counterpartyType) {
      return input.counterpartyType as CounterpartyType;
    }

    if (input.voucherType === "PT" || input.voucherType === "BC") {
      return CounterpartyType.customer;
    }

    return CounterpartyType.supplier;
  }

  private resolveAccountGroup(code: string) {
    const lead = code.trim()[0] ?? "1";
    if (lead === "1" || lead === "2") return "asset";
    if (lead === "3") return "liability";
    if (lead === "4") return "revenue";
    if (lead === "5" || lead === "6" || lead === "7" || lead === "8") return "expense";
    return "asset";
  }

  private resolveNormalBalance(accountGroup: string) {
    if (accountGroup === "liability" || accountGroup === "revenue") {
      return "credit";
    }

    return "debit";
  }

  private mapApprovalStatus(status: string) {
    if (status === "approved" || status === "posted") {
      return "approved";
    }

    if (status === "voided") {
      return "cancelled";
    }

    return "pending";
  }

  private mapMatchingStatus(status: MatchingStatus | string | null | undefined): MatchingStatusType {
    if (status === MatchingStatus.matched || status === "matched") return "matched";
    if (status === MatchingStatus.partial || status === "partial") return "partial";
    return "unmatched";
  }

  private sumMatchedAmount(matches: Array<{ matchedAmount: Prisma.Decimal | number }>) {
    return matches.reduce((sum, item) => sum + Number(item.matchedAmount), 0);
  }

  private formatCompactCurrency(value: number) {
    return new Intl.NumberFormat("en", {
      notation: "compact",
      maximumFractionDigits: 2
    }).format(value);
  }

  async listPurchasingInvoices(query?: {
    q?: string;
    docType?: string;
    costCategory?: string;
    allocationMode?: string;
    paymentStatus?: string;
  }) {
    const context = await this.ensureDefaultContext();
    const search = query?.q?.trim();

    const vouchers = await this.prisma.voucher.findMany({
      where: {
        organizationId: context.organization.id,
        voucherType: { in: ["PNK", "HDM"] },
        ...(query?.docType ? { doc_type: query.docType } : {}),
        ...(query?.costCategory ? { cost_category: query.costCategory } : {}),
        ...(query?.allocationMode ? { allocation_mode: query.allocationMode } : {}),
        ...(search
          ? {
              OR: [
                { voucherNo: { contains: search } },
                { supplier_name: { contains: search } },
                { description: { contains: search } },
                { tax_code: { contains: search } }
              ]
            }
          : {})
      },
      include: {
        lines: true,
        batch: { select: { batchCode: true } }
      },
      orderBy: { voucherDate: "desc" }
    });

    const voucherIds = vouchers.map((v) => v.id);
    const voucherNos = vouchers.map((v) => v.voucherNo);

    const [attachmentRows, paymentRows] = await Promise.all([
      voucherIds.length > 0
        ? this.prisma.attachmentFile.findMany({
            where: {
              organization_id: context.organization.id,
              entity_name: "purchasing_voucher",
              entity_id: { in: voucherIds }
            },
            orderBy: { createdAt: "asc" }
          })
        : Promise.resolve([]),
      voucherNos.length > 0
        ? this.prisma.voucher.findMany({
            where: {
              organizationId: context.organization.id,
              voucherType: { in: ["PC", "BN"] },
              reference_invoice_no: { in: voucherNos }
            },
            orderBy: { voucherDate: "desc" }
          })
        : Promise.resolve([])
    ]);

    const attachmentsByVoucher = new Map<string, any[]>();
    for (const att of attachmentRows) {
      const arr = attachmentsByVoucher.get(att.entity_id) || [];
      arr.push({
        id: att.id,
        fileName: path.basename(att.storageKey),
        originalName: att.fileName,
        fileUrl: att.storageKey.startsWith("http") ? att.storageKey : `http://localhost:4000${att.storageKey}`,
        storageKey: att.storageKey,
        mimeType: att.mimeType,
        size: Number(att.file_size)
      });
      attachmentsByVoucher.set(att.entity_id, arr);
    }

    const paymentsByVoucherNo = new Map<string, any[]>();
    for (const p of paymentRows) {
      if (!p.reference_invoice_no) continue;
      const arr = paymentsByVoucherNo.get(p.reference_invoice_no) || [];
      arr.push({
        id: p.id,
        voucherNo: p.voucherNo,
        voucherType: p.voucherType,
        voucherDate: p.voucherDate.toISOString().slice(0, 10),
        paymentChannel: p.payment_channel || (p.voucherType === "BN" ? "bank" : "cash"),
        totalAmount: Number(p.total_debit || p.total_credit || 0),
        description: p.description || ""
      });
      paymentsByVoucherNo.set(p.reference_invoice_no, arr);
    }

    return vouchers.map((v) => {
      const firstLine = v.lines.find((l) => Number(l.debit_amount) > 0) || v.lines[0];
      const vatLine = v.lines.find((l) => l.tax_rate && Number(l.tax_rate) > 0);
      const isPaid = Number(v.matched_amount) >= Number(v.total_credit) && Number(v.total_credit) > 0;
      return {
        id: v.id,
        voucherNo: v.voucherNo,
        voucherDate: v.voucherDate.toISOString().slice(0, 10),
        docType: (v.doc_type || (v.voucherType === "PNK" ? "PURCHASE_SLIP" : "VAT_INVOICE")) as any,
        supplierName: v.supplier_name || "Thương lái vựa dừa",
        supplierCode: undefined,
        taxCode: v.tax_code || undefined,
        invoiceSeries: v.invoice_series || undefined,
        invoiceTemplate: v.invoice_template || undefined,
        counterpartyAddress: v.counterparty_address || undefined,
        counterpartyIdNo: v.counterparty_id_no || undefined,
        paymentMethodLabel: v.payment_method_label || undefined,
        taxAuthorityCode: v.tax_authority_code || undefined,
        vatRateLabel: v.vat_rate_label || undefined,
        costCategory: (v.cost_category || "RAW_MATERIAL") as any,
        processStage: (v.process_stage || undefined) as any,
        allocationMode: (v.allocation_mode || "BATCH") as any,
        batchId: v.batch_id || undefined,
        batchCode: v.batch?.batchCode || undefined,
        vehiclePlate: (v.description?.match(/xe\s+([0-9A-Z.-]+)/i)?.[1]) || undefined,
        netWeightKg: firstLine?.quantity ? Number(firstLine.quantity) : undefined,
        unitPrice: firstLine?.unit_price ? Number(firstLine.unit_price) : undefined,
        handlingFee: firstLine?.quantity && firstLine?.unit_price
          ? Math.max(0, Number(v.total_credit) - Math.round(Number(firstLine.quantity) * Number(firstLine.unit_price)) - (v.lines[1]?.tax_rate ? Number(v.lines[1].debit_amount) : 0))
          : undefined,
        subtotal: Number(firstLine?.debit_amount || v.total_debit),
        vatRate: vatLine?.tax_rate ? Number(vatLine.tax_rate) : undefined,
        vatAmount: vatLine ? Number(vatLine.debit_amount) : 0,
        totalAmount: Number(v.total_credit),
        description: v.description || "",
        paymentStatus: isPaid ? "PAID" : "UNPAID",
        paymentVoucherNo: isPaid ? v.reference_invoice_no : undefined,
        checksum: v.source_checksum || undefined,
        attachments: attachmentsByVoucher.get(v.id) || [],
        paymentVouchers: paymentsByVoucherNo.get(v.voucherNo) || [],
        createdAt: v.createdAt.toISOString()
      };
    });
  }

  async checkDuplicateInvoice(query: { taxCode?: string; series?: string; invoiceNo?: string; docType?: string }) {
    const context = await this.ensureDefaultContext();
    if (!query.invoiceNo?.trim()) {
      return { isDuplicate: false };
    }

    if (query.docType === "VAT_INVOICE") {
      const normTax = (query.taxCode || "").trim().toUpperCase();
      const normSeries = (query.series || "").trim().toUpperCase();
      const normNo = (query.invoiceNo || "").trim().toUpperCase();
      const checksum = createHash("md5").update(`${normTax}_${normSeries}_${normNo}`).digest("hex");

      const existing = await this.prisma.voucher.findFirst({
        where: {
          organizationId: context.organization.id,
          source_checksum: checksum
        }
      });

      if (existing) {
        return {
          isDuplicate: true,
          message: `Trùng hóa đơn: Số ${existing.voucherNo} (Ký hiệu ${existing.invoice_series || "N/A"}) của NCC ${existing.supplier_name || "N/A"} đã tồn tại trong hệ thống ngày ${new Date(existing.voucherDate).toLocaleDateString("vi-VN")}.`,
          existingVoucher: {
            id: existing.id,
            voucherNo: existing.voucherNo,
            voucherDate: existing.voucherDate,
            amount: Number(existing.total_credit),
            supplierName: existing.supplier_name
          }
        };
      }
    } else {
      const existing = await this.prisma.voucher.findFirst({
        where: {
          organizationId: context.organization.id,
          voucherNo: query.invoiceNo.trim()
        }
      });

      if (existing) {
        return {
          isDuplicate: true,
          message: `Trùng số phiếu: Phiếu số ${existing.voucherNo} đã tồn tại trong hệ thống.`,
          existingVoucher: {
            id: existing.id,
            voucherNo: existing.voucherNo,
            voucherDate: existing.voucherDate,
            amount: Number(existing.total_credit)
          }
        };
      }
    }

    return { isDuplicate: false };
  }

  async savePurchasingUploadedFiles(
    files: Array<{ originalname: string; mimetype: string; size: number; buffer: Buffer }>,
    meta: { voucherNo?: string; voucherDate?: string; docType?: string; costCategory?: string }
  ) {
    const allowedExts = new Set([".pdf", ".xml", ".jpg", ".jpeg", ".png", ".webp"]);
    const maxFileSize = 10 * 1024 * 1024; // 10MB

    const dateStr = meta.voucherDate && /^\d{4}-\d{2}-\d{2}$/.test(meta.voucherDate)
      ? meta.voucherDate
      : new Date().toISOString().slice(0, 10);
    const [yyyy, mm, dd] = dateStr.split("-");
    const yyyymmdd = `${yyyy}${mm}${dd}`;

    const rawVoucherNo = (meta.voucherNo || "CHUNGTU").trim().toUpperCase();
    const safeVoucherNo = rawVoucherNo.replace(/[^A-Z0-9_-]/g, "-").replace(/-+/g, "-") || "CHUNGTU";

    let docFolder = "phieu-can";
    if (meta.docType === "VAT_INVOICE") {
      docFolder = "hoa-don-vat";
    } else if (safeVoucherNo.startsWith("PC-") || meta.costCategory === "OVERHEAD") {
      docFolder = "phieu-chi";
    }

    const uploadsBase = path.resolve(__dirname, "../../../../public/uploads");
    const targetDir = path.join(uploadsBase, "purchasing", yyyy, mm, docFolder);
    fs.mkdirSync(targetDir, { recursive: true });

    const savedFiles: PurchasingAttachmentInput[] = [];

    for (const file of files) {
      const ext = path.extname(file.originalname || "").toLowerCase();
      if (!allowedExts.has(ext)) {
        throw new BadRequestException(`Định dạng tệp không hợp lệ (${file.originalname}). Chỉ chấp nhận: .pdf, .xml, .jpg, .jpeg, .png, .webp`);
      }
      if (file.size > maxFileSize) {
        throw new BadRequestException(`Tệp "${file.originalname}" vượt quá giới hạn 10MB.`);
      }

      const randomHash = randomBytes(3).toString("hex");
      const storedFileName = `${safeVoucherNo}_${yyyymmdd}_${randomHash}${ext}`;
      const absPath = path.join(targetDir, storedFileName);
      fs.writeFileSync(absPath, file.buffer);

      const storageKey = `/uploads/purchasing/${yyyy}/${mm}/${docFolder}/${storedFileName}`;
      const fileHash = createHash("sha256").update(file.buffer).digest("hex");

      savedFiles.push({
        fileName: storedFileName,
        originalName: file.originalname,
        fileUrl: `http://localhost:4000${storageKey}`,
        storageKey,
        mimeType: file.mimetype || "application/octet-stream",
        size: file.size,
        fileHash
      });
    }

    return { files: savedFiles };
  }

  async getPurchasingAttachmentFile(id: string) {
    const record = await this.prisma.attachmentFile.findUnique({ where: { id } });
    if (!record) {
      throw new NotFoundException("Không tìm thấy tệp đính kèm.");
    }
    const relPath = record.storageKey.replace(/^https?:\/\/[^/]+/, "").replace(/^\/uploads\/?/, "");
    const uploadsBase = path.resolve(__dirname, "../../../../public/uploads");
    const absolutePath = path.join(uploadsBase, relPath);
    if (!fs.existsSync(absolutePath)) {
      throw new NotFoundException("Tệp vật lý không tồn tại trên máy chủ.");
    }
    return {
      absolutePath,
      originalName: record.fileName,
      mimeType: record.mimeType
    };
  }

  async attachFilesToPurchasingInvoice(
    id: string,
    files: Array<{ originalname: string; mimetype: string; size: number; buffer: Buffer }>
  ) {
    const context = await this.ensureDefaultContext();
    const voucher = await this.prisma.voucher.findUnique({ where: { id } });
    if (!voucher) {
      throw new NotFoundException("Không tìm thấy chứng từ.");
    }

    const existingCount = await this.prisma.attachmentFile.count({
      where: {
        organization_id: context.organization.id,
        entity_name: "purchasing_voucher",
        entity_id: id
      }
    });

    const saved = await this.savePurchasingUploadedFiles(files, {
      voucherNo: voucher.voucherNo,
      voucherDate: voucher.voucherDate.toISOString().slice(0, 10),
      docType: voucher.doc_type || undefined,
      costCategory: voucher.cost_category || undefined
    });

    const now = new Date();
    const attachmentRecords = saved.files.map((att) => {
      const storageKey = att.storageKey || att.fileUrl;
      const fileHash = att.fileHash || createHash("sha256").update(`${id}_${storageKey}_${randomUUID()}`).digest("hex");
      return {
        id: randomUUID(),
        organization_id: context.organization.id,
        entity_name: "purchasing_voucher",
        entity_id: id,
        fileName: att.originalName || att.fileName,
        mimeType: att.mimeType || "application/octet-stream",
        file_size: BigInt(att.size || 0),
        storageKey,
        file_hash: `${fileHash.slice(0, 100)}_${randomBytes(3).toString("hex")}`,
        created_by: context.user.id,
        createdAt: now
      };
    });

    if (attachmentRecords.length > 0) {
      await this.prisma.attachmentFile.createMany({ data: attachmentRecords });
    }

    const createdItems = attachmentRecords.map((rec) => ({
      id: rec.id,
      fileName: path.basename(rec.storageKey),
      originalName: rec.fileName,
      fileUrl: rec.storageKey.startsWith("http") ? rec.storageKey : `http://localhost:4000${rec.storageKey}`,
      storageKey: rec.storageKey,
      mimeType: rec.mimeType,
      size: Number(rec.file_size)
    }));

    return { attachments: createdItems, totalCount: existingCount + createdItems.length };
  }

  async updatePurchasingInvoice(id: string, input: Record<string, any>) {
    const voucher = await this.prisma.voucher.findUnique({ where: { id }, include: { lines: true } });
    if (!voucher) {
      throw new NotFoundException("Không tìm thấy chứng từ.");
    }

    const nextDate = input.voucherDate ? new Date(input.voucherDate) : voucher.voucherDate;
    const nextTotal = input.totalAmount !== undefined ? Number(input.totalAmount) : Number(voucher.total_credit);
    const nextSupplier = input.supplierName !== undefined ? String(input.supplierName).trim() : voucher.supplier_name;
    const nextDesc = input.description !== undefined ? String(input.description).trim() : voucher.description;
    const nextCostCat = input.costCategory || voucher.cost_category;
    const nextAlloc = input.allocationMode || voucher.allocation_mode;

    await this.prisma.$transaction(async (tx) => {
      await tx.voucher.update({
        where: { id },
        data: {
          voucherDate: nextDate,
          posting_date: nextDate,
          supplier_name: nextSupplier,
          description: nextDesc,
          cost_category: nextCostCat,
          allocation_mode: nextAlloc,
          total_debit: nextTotal,
          total_credit: nextTotal,
          updatedAt: new Date()
        }
      });

      const firstLine = voucher.lines.find((l) => l.lineNo === 1) || voucher.lines[0];
      if (firstLine && (input.netWeightKg !== undefined || input.unitPrice !== undefined || input.subtotal !== undefined)) {
        await tx.voucherLine.update({
          where: { id: firstLine.id },
          data: {
            quantity: input.netWeightKg !== undefined ? Number(input.netWeightKg) : firstLine.quantity,
            unit_price: input.unitPrice !== undefined ? Number(input.unitPrice) : firstLine.unit_price,
            debit_amount: input.subtotal !== undefined ? Number(input.subtotal) : firstLine.debit_amount,
            cost_category: nextCostCat
          }
        });
      }

      await this.createAuditEvent(tx, {
        organizationId: voucher.organizationId,
        actorUserId: voucher.createdBy,
        entityName: "Voucher",
        entityId: id,
        action: "PURCHASING_INVOICE_UPDATED",
        beforePayload: {
          voucherNo: voucher.voucherNo,
          supplierName: voucher.supplier_name,
          totalAmount: Number(voucher.total_credit),
          description: voucher.description
        },
        afterPayload: {
          voucherNo: voucher.voucherNo,
          supplierName: nextSupplier,
          totalAmount: nextTotal,
          description: nextDesc
        }
      });
    });

    return { updated: true, id };
  }

  async deletePurchasingInvoice(id: string) {
    const voucher = await this.prisma.voucher.findUnique({ where: { id } });
    if (!voucher) {
      throw new NotFoundException("Không tìm thấy chứng từ.");
    }

    const attachments = await this.prisma.attachmentFile.findMany({
      where: { entity_name: "purchasing_voucher", entity_id: id }
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.attachmentFile.deleteMany({
        where: { entity_name: "purchasing_voucher", entity_id: id }
      });
      await tx.voucherLine.deleteMany({
        where: { voucherId: id }
      });
      await tx.voucher.delete({
        where: { id }
      });
      await this.createAuditEvent(tx, {
        organizationId: voucher.organizationId,
        actorUserId: voucher.createdBy,
        entityName: "Voucher",
        entityId: id,
        action: "PURCHASING_INVOICE_DELETED",
        beforePayload: {
          voucherNo: voucher.voucherNo,
          supplierName: voucher.supplier_name,
          totalAmount: Number(voucher.total_credit),
          description: voucher.description
        }
      });
    });

    const uploadsBase = path.resolve(__dirname, "../../../../public/uploads");
    for (const att of attachments) {
      const relPath = att.storageKey.replace(/^https?:\/\/[^/]+/, "").replace(/^\/uploads\/?/, "");
      const absPath = path.join(uploadsBase, relPath);
      if (fs.existsSync(absPath)) {
        try { fs.unlinkSync(absPath); } catch {}
      }
    }

    return { deleted: true, id };
  }

  async createPurchasingInvoice(input: CreatePurchasingInvoiceInput) {
    const context = await this.ensureDefaultContext(input.createdBy);

    let checksum = "";
    if (input.docType === "VAT_INVOICE") {
      const normTax = (input.taxCode || "").trim().toUpperCase();
      const normSeries = (input.invoiceSeries || "").trim().toUpperCase();
      const normNo = (input.voucherNo || "").trim().toUpperCase();
      if (!normNo) {
        throw new BadRequestException("Số hóa đơn GTGT không được để trống.");
      }
      checksum = createHash("md5").update(`${normTax}_${normSeries}_${normNo}`).digest("hex");

      const existing = await this.prisma.voucher.findFirst({
        where: {
          organizationId: context.organization.id,
          source_checksum: checksum
        }
      });
      if (existing) {
        throw new BadRequestException(
          `CẢNH BÁO TRÙNG HÓA ĐƠN: Hóa đơn số ${input.voucherNo} (Ký hiệu: ${input.invoiceSeries || "N/A"}, MST: ${input.taxCode || "N/A"}) đã tồn tại trong hệ thống (nhập ngày ${new Date(existing.voucherDate).toLocaleDateString("vi-VN")}).`
        );
      }
    } else {
      const existing = await this.prisma.voucher.findFirst({
        where: {
          organizationId: context.organization.id,
          voucherType: "PNK",
          voucherNo: input.voucherNo
        }
      });
      if (existing) {
        throw new BadRequestException(
          `CẢNH BÁO TRÙNG PHIẾU CÂN: Phiếu số ${input.voucherNo} đã tồn tại trong hệ thống.`
        );
      }
      checksum = createHash("md5").update(`PURCHASE_${input.voucherNo.trim().toUpperCase()}`).digest("hex");
    }

    const voucher = await this.prisma.$transaction(async (tx) => {
      let supplierId: string | null = null;
      if (input.supplierName) {
        const sup = await tx.supplier.findFirst({
          where: {
            organizationId: context.organization.id,
            OR: [
              ...(input.supplierCode ? [{ code: input.supplierCode }] : []),
              { name: input.supplierName },
              ...(input.taxCode ? [{ taxCode: input.taxCode }] : [])
            ]
          }
        });
        if (sup) {
          supplierId = sup.id;
          if ((input.supplierPhone && !sup.phone) || (input.vehiclePlate && !sup.short_name)) {
            await tx.supplier.update({
              where: { id: sup.id },
              data: {
                ...(input.supplierPhone && !sup.phone ? { phone: input.supplierPhone.trim() } : {}),
                ...(input.vehiclePlate && !sup.short_name ? { short_name: input.vehiclePlate.trim() } : {})
              }
            });
          }
        } else {
          const resolvedTraderType = input.traderType || (input.costCategory === "RAW_MATERIAL" ? "WALK_IN" : "VENDOR");
          const codePrefix = resolvedTraderType === "WALK_IN" ? "TLVL" : resolvedTraderType === "REGULAR" ? "TL" : "NCC";
          const uniqueCode = input.supplierCode || `${codePrefix}-${Date.now().toString().slice(-6)}`;
          const existingCode = await tx.supplier.findFirst({
            where: { organizationId: context.organization.id, code: uniqueCode }
          });
          const safeCode = existingCode ? `${codePrefix}-${Date.now().toString().slice(-6)}` : uniqueCode;

          const newSup = await tx.supplier.create({
            data: {
              id: randomUUID(),
              organizationId: context.organization.id,
              code: safeCode,
              name: input.supplierName,
              taxCode: input.taxCode || null,
              phone: input.supplierPhone?.trim() || null,
              address: input.supplierAddress?.trim() || null,
              short_name: input.vehiclePlate?.trim() || null,
              source_record_id: resolvedTraderType,
              status: "active",
              createdAt: new Date(),
              updatedAt: new Date()
            }
          });
          supplierId = newSup.id;
        }
      }

      let debitAccountCode = "152";
      if (input.costCategory === "PROCESSING") debitAccountCode = "154";
      else if (input.costCategory === "OVERHEAD") debitAccountCode = "642";

      const neededAccountCodes = [debitAccountCode, "331"];
      if (input.vatAmount && input.vatAmount > 0) {
        neededAccountCodes.push("1331");
      }
      const accountMap = await this.ensureAccountsBatch(tx, context.organization.id, neededAccountCodes);
      const debitAccountId = accountMap.get(debitAccountCode)!;
      const creditAccountId = accountMap.get("331")!;

      const created = await tx.voucher.create({
        data: {
          id: randomUUID(),
          organizationId: context.organization.id,
          voucherType: input.docType === "PURCHASE_SLIP" ? "PNK" : "HDM",
          voucherNo: input.voucherNo,
          voucherDate: new Date(input.voucherDate),
          posting_date: new Date(input.voucherDate),
          currencyCode: "VND",
          exchange_rate: 1,
          status: "approved",
          approval_status: "approved",
          description: input.description || (input.docType === "PURCHASE_SLIP"
            ? `Thu mua cơm dừa xe ${input.vehiclePlate || ""} từ thương lái ${input.supplierName} (${input.netWeightKg || 0} kg)`
            : `Hóa đơn chi phí ${input.costCategory} từ ${input.supplierName}`),
          counterparty_type: CounterpartyType.supplier,
          reference_invoice_no: input.voucherNo,
          source_checksum: checksum,
          batch_id: input.batchId || null,
          doc_type: input.docType,
          cost_category: input.costCategory,
          process_stage: input.processStage || null,
          allocation_mode: input.allocationMode,
          invoice_series: input.invoiceSeries || null,
          invoice_template: input.invoiceTemplate || null,
          tax_code: input.taxCode || null,
          supplier_name: input.supplierName,
          counterparty_address: input.counterpartyAddress || input.supplierAddress || null,
          counterparty_id_no: input.counterpartyIdNo || null,
          payment_method_label: input.paymentMethodLabel || (input.docType === "VAT_INVOICE" ? "CK" : "TM"),
          tax_authority_code: input.taxAuthorityCode || null,
          vat_rate_label: input.vatRateLabel || (input.docType === "VAT_INVOICE" ? `${input.vatRate ?? 8}%` : "KCT"),
          total_debit: input.totalAmount,
          total_credit: input.totalAmount,
          createdBy: context.user.id,
          updated_by: context.user.id,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });

      const lineNow = new Date();
      const voucherLinesToCreate: Prisma.VoucherLineCreateManyInput[] = [
        {
          id: randomUUID(),
          voucherId: created.id,
          lineNo: 1,
          account_id: debitAccountId,
          supplier_id: supplierId,
          debit_amount: input.subtotal,
          credit_amount: 0,
          quantity: input.netWeightKg || null,
          unit_price: input.unitPrice || null,
          tax_rate: input.vatRate || null,
          cost_category: input.costCategory,
          process_stage: input.processStage || null,
          memo: created.description,
          created_at: lineNow
        }
      ];

      if (input.vatAmount && input.vatAmount > 0) {
        voucherLinesToCreate.push({
          id: randomUUID(),
          voucherId: created.id,
          lineNo: 2,
          account_id: accountMap.get("1331")!,
          supplier_id: supplierId,
          debit_amount: input.vatAmount,
          credit_amount: 0,
          tax_rate: input.vatRate || null,
          cost_category: input.costCategory,
          process_stage: input.processStage || null,
          memo: `Thuế GTGT HĐ ${input.voucherNo}`,
          created_at: lineNow
        });
      }

      voucherLinesToCreate.push({
        id: randomUUID(),
        voucherId: created.id,
        lineNo: 3,
        account_id: creditAccountId,
        supplier_id: supplierId,
        debit_amount: 0,
        credit_amount: input.totalAmount,
        memo: `Công nợ phải trả ${input.supplierName}`,
        created_at: lineNow
      });

      await tx.voucherLine.createMany({ data: voucherLinesToCreate });

      if (input.attachments && input.attachments.length > 0) {
        const attachmentRows = input.attachments.map((att) => {
          const storageKey = att.storageKey || att.fileUrl;
          const fileHash = att.fileHash || createHash("sha256").update(`${created.id}_${storageKey}_${randomUUID()}`).digest("hex");
          return {
            id: randomUUID(),
            organization_id: context.organization.id,
            entity_name: "purchasing_voucher",
            entity_id: created.id,
            fileName: att.originalName || att.fileName,
            mimeType: att.mimeType || "application/octet-stream",
            file_size: BigInt(att.size || 0),
            storageKey,
            file_hash: `${fileHash.slice(0, 100)}_${randomBytes(3).toString("hex")}`,
            created_by: context.user.id,
            createdAt: lineNow
          };
        });
        await tx.attachmentFile.createMany({ data: attachmentRows });
      }

      await this.createAuditEvent(tx, {
        organizationId: context.organization.id,
        actorUserId: context.user.id,
        entityName: "purchasing_invoice",
        entityId: created.id,
        action: "purchasing_invoice_created",
        afterPayload: {
          voucherNo: created.voucherNo,
          docType: input.docType,
          totalAmount: input.totalAmount,
          supplierName: input.supplierName
        }
      });

      return created;
    });

    return voucher;
  }

  async createPaymentForInvoice(invoiceId: string, input: { paymentChannel: "cash" | "bank"; cashBookCode?: string; bankAccountCode?: string; createdBy?: string }) {
    const context = await this.ensureDefaultContext(input.createdBy);

    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.voucher.findUnique({
        where: { id: invoiceId },
        include: { lines: true }
      });

      if (!invoice) {
        throw new NotFoundException(`Không tìm thấy chứng từ với ID ${invoiceId}`);
      }

      const paymentType: CashVoucherType = input.paymentChannel === "cash" ? "PC" : "BN";
      const paymentNo = `${paymentType}-${Date.now().toString().slice(-6)}`;
      const amount = Number(invoice.total_credit);

      const cashBookId = input.paymentChannel === "cash"
        ? await this.ensureCashBook(tx, context.organization.id, input.cashBookCode || "QUY-XUONG")
        : null;
      const bankAccountId = input.paymentChannel === "bank"
        ? await this.ensureBankAccount(tx, context.organization.id, input.bankAccountCode || "VCB-001", context.organization.name)
        : null;

      const paymentVoucher = await tx.voucher.create({
        data: {
          id: randomUUID(),
          organizationId: context.organization.id,
          voucherType: paymentType,
          voucherNo: paymentNo,
          voucherDate: new Date(),
          posting_date: new Date(),
          currencyCode: "VND",
          exchange_rate: 1,
          status: "approved",
          approval_status: "approved",
          description: `Thanh toán cho ${invoice.supplier_name || "NCC"} theo ${invoice.doc_type === "PURCHASE_SLIP" ? "phiếu cân" : "hóa đơn"} ${invoice.voucherNo}`,
          payment_channel: input.paymentChannel === "cash" ? PaymentChannel.cash : PaymentChannel.bank,
          cash_book_id: cashBookId,
          bank_account_id: bankAccountId,
          counterparty_type: CounterpartyType.supplier,
          reference_invoice_no: invoice.voucherNo,
          supplier_name: invoice.supplier_name,
          tax_code: invoice.tax_code,
          invoice_series: invoice.invoice_series,
          total_debit: amount,
          total_credit: amount,
          createdBy: context.user.id,
          updated_by: context.user.id,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });

      const creditCode = input.paymentChannel === "cash" ? "1111" : "1121";
      const accountMap = await this.ensureAccountsBatch(tx, context.organization.id, ["331", creditCode]);
      const debitAccountId = accountMap.get("331")!;
      const creditAccountId = accountMap.get(creditCode)!;
      const lineNow = new Date();

      await tx.voucherLine.createMany({
        data: [
          {
            id: randomUUID(),
            voucherId: paymentVoucher.id,
            lineNo: 1,
            account_id: debitAccountId,
            debit_amount: amount,
            credit_amount: 0,
            memo: `Thanh toán công nợ ${invoice.supplier_name || "NCC"}`,
            created_at: lineNow
          },
          {
            id: randomUUID(),
            voucherId: paymentVoucher.id,
            lineNo: 2,
            account_id: creditAccountId,
            bank_account_id: bankAccountId,
            debit_amount: 0,
            credit_amount: amount,
            memo: paymentVoucher.description,
            created_at: lineNow
          }
        ]
      });

      await tx.voucher.update({
        where: { id: invoiceId },
        data: {
          matched_amount: { increment: amount },
          status: "posted"
        }
      });

      await this.createAuditEvent(tx, {
        organizationId: context.organization.id,
        actorUserId: context.user.id,
        entityName: "Voucher",
        entityId: paymentVoucher.id,
        action: "PURCHASING_PAYMENT_CREATED",
        afterPayload: {
          paymentVoucherNo: paymentVoucher.voucherNo,
          invoiceNo: invoice.voucherNo,
          channel: input.paymentChannel,
          amount
        }
      });

      return {
        paymentVoucher,
        updatedInvoice: invoice
      };
    });
  }

  async listProductionBatches(query?: { q?: string; status?: string }) {
    const context = await this.ensureDefaultContext();
    const search = query?.q?.trim();

    const batches = await this.prisma.productionBatch.findMany({
      where: {
        organizationId: context.organization.id,
        ...(query?.status ? { status: query.status } : {}),
        ...(search ? {
          OR: [
            { batchCode: { contains: search } },
            { supplierName: { contains: search } },
            { notes: { contains: search } }
          ]
        } : {})
      },
      orderBy: [{ batchDate: "desc" }, { createdAt: "desc" }]
    });

    return batches.map((b) => ({
      id: b.id,
      batchCode: b.batchCode,
      batchDate: b.batchDate.toISOString().slice(0, 10),
      supplierId: b.supplierId || undefined,
      supplierName: b.supplierName || undefined,
      rawMaterialKg: Number(b.rawMaterialKg),
      crudeOilKg: Number(b.crudeOilKg),
      crudeOilLiters: Number(b.crudeOilLiters),
      byproductKg: Number(b.byproductKg),
      oilYieldRate: Number(b.oilYieldRate),
      lossRate: Number(b.lossRate),
      rawMaterialCost: Number(b.rawMaterialCost),
      processingCost: Number(b.processingCost),
      overheadCost: Number(b.overheadCost),
      byproductRecovery: Number(b.byproductRecovery),
      totalCost: Number(b.totalCost),
      unitCostPerKg: Number(b.unitCostPerKg),
      status: b.status as any,
      notes: b.notes || undefined,
      createdAt: b.createdAt.toISOString()
    }));
  }

  async createProductionBatch(input: CreateProductionBatchInput) {
    const context = await this.ensureDefaultContext(input.createdBy);

    const crudeOilLiters = Number((input.crudeOilKg / 0.915).toFixed(1));
    const byproductKg = input.byproductKg ?? 0;
    const oilYieldRate = input.rawMaterialKg > 0 
      ? Number(((input.crudeOilKg / input.rawMaterialKg) * 100).toFixed(2))
      : 0;
    const byproductRate = input.rawMaterialKg > 0
      ? Number(((byproductKg / input.rawMaterialKg) * 100).toFixed(2))
      : 0;
    const lossRate = Number(Math.max(0, 100 - oilYieldRate - byproductRate).toFixed(2));

    const rawCost = input.rawMaterialCost ?? (input.rawMaterialKg * 4200);
    const procCost = input.processingCost ?? (input.crudeOilKg * 1850);
    const ovhCost = input.overheadCost ?? (input.crudeOilKg * 500);
    const bprCost = input.byproductRecovery ?? (byproductKg * 1200);
    const totalCost = rawCost + procCost + ovhCost - bprCost;
    const unitCostPerKg = input.crudeOilKg > 0 ? Math.round(totalCost / input.crudeOilKg) : 0;

    const batch = await this.prisma.productionBatch.create({
      data: {
        id: randomUUID(),
        organizationId: context.organization.id,
        batchCode: input.batchCode,
        batchDate: new Date(input.batchDate),
        supplierName: input.supplierName || null,
        supplierId: input.supplierId || null,
        rawMaterialKg: input.rawMaterialKg,
        crudeOilKg: input.crudeOilKg,
        crudeOilLiters: crudeOilLiters,
        byproductKg: byproductKg,
        oilYieldRate: oilYieldRate,
        lossRate: lossRate,
        rawMaterialCost: rawCost,
        processingCost: procCost,
        overheadCost: ovhCost,
        byproductRecovery: bprCost,
        totalCost: totalCost,
        unitCostPerKg: unitCostPerKg,
        status: input.status || "COMPLETED",
        notes: input.notes || null,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });

    return batch;
  }

  async getSupplierYieldPerformance() {
    const context = await this.ensureDefaultContext();
    const batches = await this.prisma.productionBatch.findMany({
      where: { organizationId: context.organization.id }
    });

    const map = new Map<string, {
      supplierName: string;
      batchCount: number;
      totalRawKg: number;
      totalCrudeOilKg: number;
      totalByproductKg: number;
    }>();

    for (const b of batches) {
      const name = b.supplierName || "Thương lái lẻ";
      const existing = map.get(name) || {
        supplierName: name,
        batchCount: 0,
        totalRawKg: 0,
        totalCrudeOilKg: 0,
        totalByproductKg: 0
      };

      existing.batchCount += 1;
      existing.totalRawKg += Number(b.rawMaterialKg);
      existing.totalCrudeOilKg += Number(b.crudeOilKg);
      existing.totalByproductKg += Number(b.byproductKg);
      map.set(name, existing);
    }

    const results = Array.from(map.values()).map((item) => {
      const avgYieldRate = item.totalRawKg > 0
        ? Number(((item.totalCrudeOilKg / item.totalRawKg) * 100).toFixed(2))
        : 0;

      let rating: "EXCELLENT" | "GOOD" | "AVERAGE" | "POOR" = "AVERAGE";
      let recommendation = "";

      if (avgYieldRate >= 22.0) {
        rating = "EXCELLENT";
        recommendation = "[XUẤT SẮC] Cơm dừa già, khô, tỷ lệ dầu rất cao (>22%). Ưu tiên tăng sản lượng thu mua.";
      } else if (avgYieldRate >= 20.0) {
        rating = "GOOD";
        recommendation = "[ĐẠT CHUẨN] Đạt chuẩn định mức xưởng (20-22%). Giữ nguyên giá thu mua.";
      } else if (avgYieldRate >= 18.5) {
        rating = "AVERAGE";
        recommendation = "[TRUNG BÌNH] Tỷ lệ dầu ở ngưỡng tối thiểu (18.5-20%). Cần kiểm tra kỹ độ ẩm khi cân.";
      } else {
        rating = "POOR";
        recommendation = "[CẢNH BÁO] Cơm dừa nhiều nước hoặc dừa non (<18%). Đàm phán giảm giá thu mua hoặc trừ tỷ lệ nước.";
      }

      return {
        supplierName: item.supplierName,
        batchCount: item.batchCount,
        totalRawKg: item.totalRawKg,
        totalCrudeOilKg: item.totalCrudeOilKg,
        totalByproductKg: item.totalByproductKg,
        avgYieldRate,
        rating,
        recommendation
      };
    });

    results.sort((a, b) => b.avgYieldRate - a.avgYieldRate);
    return results;
  }

  private async ensureCustomer(
    tx: Prisma.TransactionClient,
    organizationId: string,
    customerName: string,
    taxCode?: string,
    customerCode?: string
  ): Promise<string> {
    const existing = await tx.customer.findFirst({
      where: {
        organizationId,
        OR: [
          ...(customerCode ? [{ code: customerCode }] : []),
          { name: customerName },
          ...(taxCode ? [{ taxCode }] : [])
        ]
      }
    });

    if (existing) {
      return existing.id;
    }

    const baseCode = (customerCode || customerName)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase()
      .slice(0, 10);
    const safeCode = `KH_${baseCode || "KHACH"}_${Date.now().toString().slice(-4)}`;

    const created = await tx.customer.create({
      data: {
        id: randomUUID(),
        organizationId,
        code: safeCode,
        name: customerName,
        taxCode: taxCode || null,
        status: "active",
        createdAt: new Date()
      }
    });

    return created.id;
  }

  private resolvePeriodWindow(period?: string): {
    threshold: Date | null;
    periodKey: string;
    monthsCount: number;
  } {
    const key = (period || "ALL").toUpperCase();
    if (key === "ALL") {
      return { threshold: null, periodKey: "ALL", monthsCount: 0 };
    }
    const anchor = new Date("2026-11-22T00:00:00.000Z");
    const monthsCount = key === "1M" ? 1 : key === "6M" ? 6 : 3;
    const threshold = new Date(anchor);
    threshold.setMonth(threshold.getMonth() - monthsCount);
    return { threshold, periodKey: key === "1M" || key === "6M" ? key : "3M", monthsCount };
  }

  async getDebtsSummary(query?: { period?: string; side?: string }) {
    const context = await this.ensureDefaultContext();
    const { threshold, periodKey } = this.resolvePeriodWindow(query?.period || "3M");
    const sideFilter = (query?.side || "ALL").toUpperCase();

    const [invoices, allPayments] = await Promise.all([
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: { in: ["PNK", "HDM", "HDB"] },
          ...(threshold ? { voucherDate: { gte: threshold } } : {})
        },
        include: { lines: true },
        orderBy: { voucherDate: "desc" }
      }),
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: { in: ["PT", "PC", "BC", "BN"] },
          reference_invoice_no: { not: null }
        },
        select: {
          reference_invoice_no: true,
          voucherNo: true,
          voucherType: true,
          total_debit: true,
          total_credit: true,
          voucherDate: true,
          payment_channel: true
        }
      })
    ]);

    const paymentsByInvoice = new Map<string, typeof allPayments>();
    for (const p of allPayments) {
      if (!p.reference_invoice_no) continue;
      const list = paymentsByInvoice.get(p.reference_invoice_no) ?? [];
      list.push(p);
      paymentsByInvoice.set(p.reference_invoice_no, list);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    type DebtInvoiceItem = {
      id: string;
      voucherNo: string;
      voucherDate: string;
      dueDate: string;
      docType: string;
      side: "AR" | "AP";
      totalAmount: number;
      paidAmount: number;
      remainingAmount: number;
      overdueDays: number;
      isOverdue: boolean;
      paymentStatus: "PAID" | "PARTIAL" | "UNPAID";
      description: string;
    };

    type CounterpartyRow = {
      key: string;
      side: "AR" | "AP";
      name: string;
      taxCode?: string;
      invoiceCount: number;
      unpaidInvoiceCount: number;
      totalInvoiced: number;
      totalPaid: number;
      remainingAmount: number;
      overdueAmount: number;
      maxOverdueDays: number;
      invoices: DebtInvoiceItem[];
    };

    const counterpartyMap = new Map<string, CounterpartyRow>();
    const agingBuckets = [
      { key: "CURRENT", label: "Trong hạn thanh toán", arAmount: 0, arCount: 0, apAmount: 0, apCount: 0 },
      { key: "D1_15", label: "Quá hạn 1 – 15 ngày", arAmount: 0, arCount: 0, apAmount: 0, apCount: 0 },
      { key: "D16_30", label: "Quá hạn 16 – 30 ngày", arAmount: 0, arCount: 0, apAmount: 0, apCount: 0 },
      { key: "D30_PLUS", label: "Quá hạn trên 30 ngày", arAmount: 0, arCount: 0, apAmount: 0, apCount: 0 }
    ];

    let totalReceivable = 0;
    let overdueReceivable = 0;
    let unpaidArCount = 0;
    let totalPayable = 0;
    let overduePayable = 0;
    let unpaidApCount = 0;

    for (const v of invoices) {
      const side: "AR" | "AP" = v.voucherType === "HDB" ? "AR" : "AP";
      const totalAmount = Number(
        side === "AR" ? (v.total_debit || v.total_credit || 0) : (v.total_credit || v.total_debit || 0)
      );

      const linkedPayments = (paymentsByInvoice.get(v.voucherNo) ?? []).filter((p) =>
        side === "AR"
          ? p.voucherType === "PT" || p.voucherType === "BC"
          : p.voucherType === "PC" || p.voucherType === "BN"
      );
      const linkedPaidSum = linkedPayments.reduce(
        (sum, p) => sum + Number(p.total_debit || p.total_credit || 0),
        0
      );
      const paidAmount = Math.min(totalAmount, Math.max(Number(v.matched_amount || 0), linkedPaidSum));
      const remainingAmount = Math.max(0, totalAmount - paidAmount);

      let paymentStatus: "PAID" | "PARTIAL" | "UNPAID" = "UNPAID";
      if (remainingAmount === 0 && totalAmount > 0) paymentStatus = "PAID";
      else if (paidAmount > 0) paymentStatus = "PARTIAL";

      const termDays = v.payment_term_days !== null && v.payment_term_days !== undefined
        ? v.payment_term_days
        : side === "AR" ? 15 : 7;
      const dueDateObj = v.due_date
        ? new Date(v.due_date)
        : new Date(v.voucherDate.getTime() + termDays * 86400000);
      const dueCompare = new Date(dueDateObj);
      dueCompare.setHours(0, 0, 0, 0);
      const diffDays = Math.round((dueCompare.getTime() - today.getTime()) / 86400000);
      const isOverdue = paymentStatus !== "PAID" && diffDays < 0;
      const overdueDays = isOverdue ? Math.abs(diffDays) : 0;

      const counterpartyName =
        v.supplier_name ||
        (side === "AR"
          ? v.description?.split("cho khách ")[1]?.split(" (")[0] || "Khách mua dầu"
          : "Thương lái / NCC");

      if (remainingAmount > 0) {
        if (side === "AR") {
          totalReceivable += remainingAmount;
          unpaidArCount += 1;
          if (isOverdue) overdueReceivable += remainingAmount;
        } else {
          totalPayable += remainingAmount;
          unpaidApCount += 1;
          if (isOverdue) overduePayable += remainingAmount;
        }

        const bucketIdx =
          overdueDays === 0 ? 0 : overdueDays <= 15 ? 1 : overdueDays <= 30 ? 2 : 3;
        if (side === "AR") {
          agingBuckets[bucketIdx].arAmount += remainingAmount;
          agingBuckets[bucketIdx].arCount += 1;
        } else {
          agingBuckets[bucketIdx].apAmount += remainingAmount;
          agingBuckets[bucketIdx].apCount += 1;
        }
      }

      const cpKey = `${side}::${counterpartyName.trim().toLowerCase()}`;
      let cp = counterpartyMap.get(cpKey);
      if (!cp) {
        cp = {
          key: cpKey,
          side,
          name: counterpartyName,
          taxCode: v.tax_code || undefined,
          invoiceCount: 0,
          unpaidInvoiceCount: 0,
          totalInvoiced: 0,
          totalPaid: 0,
          remainingAmount: 0,
          overdueAmount: 0,
          maxOverdueDays: 0,
          invoices: []
        };
        counterpartyMap.set(cpKey, cp);
      }
      if (!cp.taxCode && v.tax_code) cp.taxCode = v.tax_code;
      cp.invoiceCount += 1;
      cp.totalInvoiced += totalAmount;
      cp.totalPaid += paidAmount;
      cp.remainingAmount += remainingAmount;
      if (remainingAmount > 0) {
        cp.unpaidInvoiceCount += 1;
        if (isOverdue) {
          cp.overdueAmount += remainingAmount;
          if (overdueDays > cp.maxOverdueDays) cp.maxOverdueDays = overdueDays;
        }
        cp.invoices.push({
          id: v.id,
          voucherNo: v.voucherNo,
          voucherDate: v.voucherDate.toISOString().slice(0, 10),
          dueDate: dueDateObj.toISOString().slice(0, 10),
          docType: v.doc_type || (v.voucherType === "PNK" ? "PURCHASE_SLIP" : "VAT_INVOICE"),
          side,
          totalAmount,
          paidAmount,
          remainingAmount,
          overdueDays,
          isOverdue,
          paymentStatus,
          description: v.description || ""
        });
      }
    }

    const counterparties = Array.from(counterpartyMap.values())
      .filter((c) => sideFilter === "ALL" || c.side === sideFilter)
      .map((c) => ({
        ...c,
        invoices: c.invoices.sort((a, b) => b.overdueDays - a.overdueDays || b.remainingAmount - a.remainingAmount)
      }))
      .sort((a, b) => b.remainingAmount - a.remainingAmount || b.totalInvoiced - a.totalInvoiced);

    return {
      period: periodKey,
      kpis: {
        totalReceivable,
        overdueReceivable,
        unpaidArCount,
        totalPayable,
        overduePayable,
        unpaidApCount,
        netDebtPosition: totalReceivable - totalPayable
      },
      agingBuckets,
      counterparties
    };
  }

  async getCostAccountingSummary(period?: string) {
    const context = await this.ensureDefaultContext();
    const { threshold, periodKey, monthsCount } = this.resolvePeriodWindow(period || "ALL");

    const [batches, inputVouchers, salesVouchers, rawAssets, bankPayments] = await Promise.all([
      this.prisma.productionBatch.findMany({
        where: {
          organizationId: context.organization.id,
          ...(threshold ? { batchDate: { gte: threshold } } : {})
        },
        orderBy: { batchDate: "desc" }
      }),
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: { in: ["PNK", "HDM"] },
          ...(threshold ? { voucherDate: { gte: threshold } } : {})
        },
        include: { lines: true },
        orderBy: { voucherDate: "desc" }
      }),
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: "HDB",
          ...(threshold ? { voucherDate: { gte: threshold } } : {})
        },
        include: { lines: true },
        orderBy: { voucherDate: "desc" }
      }),
      this.prisma.fixed_assets.findMany({
        where: { organization_id: context.organization.id }
      }),
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: "BN",
          reference_invoice_no: { not: null }
        },
        select: {
          reference_invoice_no: true,
          voucherNo: true,
          total_debit: true
        }
      })
    ]);

    const bankPaymentByInvoice = new Map<string, string>();
    for (const bp of bankPayments) {
      if (bp.reference_invoice_no) {
        bankPaymentByInvoice.set(bp.reference_invoice_no, bp.voucherNo);
      }
    }

    const totalRawKgProcessed = batches.reduce((sum, b) => sum + Number(b.rawMaterialKg), 0);
    const totalCrudeOilKgProduced = batches.reduce((sum, b) => sum + Number(b.crudeOilKg), 0);
    const totalCrudeOilLitersProduced = batches.reduce((sum, b) => sum + Number(b.crudeOilLiters), 0);
    const totalByproductKgProduced = batches.reduce((sum, b) => sum + Number(b.byproductKg), 0);

    // 1. Single Source of Truth = Chứng từ kế toán đầu vào (PNK/HDM)
    let rawMaterialCost = 0;
    let rawMaterialKgPurchased = 0;
    let rawVoucherCount = 0;
    let processingCostEp = 0;
    let epVoucherCount = 0;
    let processingCostLoc = 0;
    let locVoucherCount = 0;
    let processingCostOther = 0;
    let overheadCost = 0;
    let overheadVoucherCount = 0;

    let inputVatSubtotal = 0;
    let inputVatTotal = 0;
    let inputVatEligible = 0;
    let inputVatPendingUnc = 0;
    let inputVatCount = 0;
    let inputVatPendingCount = 0;
    const inputVatPendingList: Array<{
      id: string;
      voucherNo: string;
      voucherDate: string;
      supplierName: string;
      taxCode?: string;
      subtotal: number;
      vatAmount: number;
      totalAmount: number;
    }> = [];

    const distinctMonths = new Set<string>();

    for (const v of inputVouchers) {
      distinctMonths.add(v.voucherDate.toISOString().slice(0, 7));
      const isVatInvoice = v.doc_type === "VAT_INVOICE" || v.voucherType === "HDM";
      const totalAmount = Number(v.total_credit || v.total_debit || 0);
      const firstDebitLine = v.lines.find((l) => Number(l.debit_amount) > 0) || v.lines[0];
      const vatLine = isVatInvoice
        ? v.lines.find((l) => l !== firstDebitLine && Number(l.debit_amount) > 0 && Number(l.tax_rate || 0) > 0)
        : undefined;
      const vatAmount = isVatInvoice
        ? (vatLine ? Number(vatLine.debit_amount) : Math.max(0, totalAmount - Number(firstDebitLine?.debit_amount || totalAmount)))
        : 0;
      const subtotal = isVatInvoice ? Math.max(0, totalAmount - vatAmount) : totalAmount;
      const kg = v.lines.reduce((s, l) => s + Number(l.quantity || 0), 0);

      if (v.cost_category === "RAW_MATERIAL" || !v.cost_category) {
        rawMaterialCost += subtotal;
        rawMaterialKgPurchased += kg;
        rawVoucherCount += 1;
      } else if (v.cost_category === "PROCESSING") {
        if (v.process_stage === "EP") {
          processingCostEp += subtotal;
          epVoucherCount += 1;
        } else if (v.process_stage === "LOC") {
          processingCostLoc += subtotal;
          locVoucherCount += 1;
        } else {
          processingCostOther += subtotal;
        }
      } else if (v.cost_category === "OVERHEAD") {
        overheadCost += subtotal;
        overheadVoucherCount += 1;
      }

      if (isVatInvoice) {
        inputVatCount += 1;
        inputVatSubtotal += subtotal;
        inputVatTotal += vatAmount;
        const requiresUnc = totalAmount >= 5_000_000;
        const hasUnc = bankPaymentByInvoice.has(v.voucherNo);
        if (!requiresUnc || hasUnc) {
          inputVatEligible += vatAmount;
        } else {
          inputVatPendingUnc += vatAmount;
          inputVatPendingCount += 1;
          inputVatPendingList.push({
            id: v.id,
            voucherNo: v.voucherNo,
            voucherDate: v.voucherDate.toISOString().slice(0, 10),
            supplierName: v.supplier_name || "Nhà cung cấp",
            taxCode: v.tax_code || undefined,
            subtotal,
            vatAmount,
            totalAmount
          });
        }
      }
    }

    // 2. Single Source of Truth = Chứng từ kế toán đầu ra (HDB)
    let crudeOilRevenue = 0;
    let crudeOilKgSold = 0;
    let filteredOilRevenue = 0;
    let filteredOilKgSold = 0;
    let byproductSalesRevenue = 0;
    let byproductKgSold = 0;
    let byproductVoucherCount = 0;

    let outputVatSubtotal = 0;
    let outputVatTotal = 0;
    let outputVatCount = 0;

    for (const v of salesVouchers) {
      distinctMonths.add(v.voucherDate.toISOString().slice(0, 7));
      const firstLine = v.lines.find((l) => l.quantity && Number(l.quantity) > 0) || v.lines[0];
      const quantity = firstLine?.quantity ? Number(firstLine.quantity) : 0;
      const unitPrice = firstLine?.unit_price ? Number(firstLine.unit_price) : 0;
      const vatLine = v.lines.find((l) => l.tax_rate && Number(l.tax_rate) > 0);
      const vatRate = vatLine?.tax_rate ? Number(vatLine.tax_rate) : 0;

      const totalAmount = Number(v.total_debit || v.total_credit || 0);
      const subtotal =
        quantity > 0 && unitPrice > 0
          ? Math.round(quantity * unitPrice)
          : vatRate > 0
            ? Math.round(totalAmount / (1 + vatRate / 100))
            : totalAmount;
      const vatAmount = Math.max(0, totalAmount - subtotal);

      const productType = v.cost_category || firstLine?.cost_category || "CRUDE_OIL";
      if (
        productType === "MEAL_BROWN" ||
        productType === "MEAL_WHITE" ||
        productType === "MEAL_WHOLE" ||
        productType === "BYPRODUCT"
      ) {
        byproductSalesRevenue += subtotal;
        byproductKgSold += quantity;
        byproductVoucherCount += 1;
      } else if (productType === "FILTERED_OIL") {
        filteredOilRevenue += subtotal;
        filteredOilKgSold += quantity;
      } else {
        crudeOilRevenue += subtotal;
        crudeOilKgSold += quantity;
      }

      if (v.doc_type === "VAT_INVOICE" || vatAmount > 0) {
        outputVatCount += 1;
        outputVatSubtotal += subtotal;
        outputVatTotal += vatAmount;
      }
    }

    const totalProcessingCost = processingCostEp + processingCostLoc + processingCostOther;
    const totalNetProductionCost =
      rawMaterialCost + totalProcessingCost + overheadCost - byproductSalesRevenue;

    const unitCostPerKg =
      totalCrudeOilKgProduced > 0 ? Math.round(totalNetProductionCost / totalCrudeOilKgProduced) : 0;
    const unitCostPerLiter =
      totalCrudeOilLitersProduced > 0
        ? Math.round(totalNetProductionCost / totalCrudeOilLitersProduced)
        : Math.round(unitCostPerKg * 0.915);

    const avgYieldRate =
      totalRawKgProcessed > 0
        ? Number(((totalCrudeOilKgProduced / totalRawKgProcessed) * 100).toFixed(2))
        : 0;

    const targetUnitCost = 21500;
    const unitCostVariance = unitCostPerKg - targetUnitCost;
    const varianceStatus =
      unitCostVariance <= 0 ? "EXCELLENT" : unitCostVariance <= 800 ? "WARNING" : "DANGER";

    const costElements = [
      {
        id: "1",
        code: "CP_RAW",
        name: "Nguyên liệu cơm dừa thu mua (PNK)",
        category: "RAW_MATERIAL",
        actualAmount: rawMaterialCost,
        targetAmount: Math.round(totalCrudeOilKgProduced * 20000),
        unitRate: totalCrudeOilKgProduced > 0 ? Math.round(rawMaterialCost / totalCrudeOilKgProduced) : 0,
        targetUnitRate: 20000,
        description: "Tổng hợp trực tiếp từ chứng từ thu mua cơm dừa (không VAT)",
        note: `${rawVoucherCount} phiếu cân • ${rawMaterialKgPurchased.toLocaleString("vi-VN")} kg nhập • Thu hồi ${avgYieldRate}%`
      },
      {
        id: "2",
        code: "CP_EP",
        name: "Chi phí Công đoạn Ép (Điện 3 pha & Bảo trì máy ép)",
        category: "PROCESSING",
        actualAmount: processingCostEp,
        targetAmount: Math.round(totalCrudeOilKgProduced * 1400),
        unitRate: totalCrudeOilKgProduced > 0 ? Math.round(processingCostEp / totalCrudeOilKgProduced) : 0,
        targetUnitRate: 1400,
        description: "Hóa đơn chi phí công đoạn EP (process_stage = EP) chưa gồm VAT",
        note: `${epVoucherCount} chứng từ công đoạn Ép thực tế`
      },
      {
        id: "3",
        code: "CP_LOC",
        name: "Chi phí Công đoạn Lọc (Màng lọc & Vật tư tiêu hao)",
        category: "PROCESSING",
        actualAmount: processingCostLoc,
        targetAmount: Math.round(totalCrudeOilKgProduced * 500),
        unitRate: totalCrudeOilKgProduced > 0 ? Math.round(processingCostLoc / totalCrudeOilKgProduced) : 0,
        targetUnitRate: 500,
        description: "Hóa đơn chi phí công đoạn LOC (process_stage = LOC) chưa gồm VAT",
        note: `${locVoucherCount} chứng từ công đoạn Lọc thực tế`
      },
      ...(processingCostOther > 0
        ? [
            {
              id: "4",
              code: "CP_PROC_OTHER",
              name: "Chi phí Chế biến khác & Đóng phuy",
              category: "PROCESSING",
              actualAmount: processingCostOther,
              targetAmount: Math.round(totalCrudeOilKgProduced * 200),
              unitRate:
                totalCrudeOilKgProduced > 0
                  ? Math.round(processingCostOther / totalCrudeOilKgProduced)
                  : 0,
              targetUnitRate: 200,
              description: "Chi phí chế biến khác chưa gắn EP/LOC",
              note: "Hạch toán thực tế từ hóa đơn đầu vào"
            }
          ]
        : []),
      {
        id: "5",
        code: "CP_OVERHEAD",
        name: "Chi phí Vận hành chung & Quản lý xưởng",
        category: "OVERHEAD",
        actualAmount: overheadCost,
        targetAmount: Math.round(totalCrudeOilKgProduced * 550),
        unitRate: totalCrudeOilKgProduced > 0 ? Math.round(overheadCost / totalCrudeOilKgProduced) : 0,
        targetUnitRate: 550,
        description: "Chi phí quản lý xưởng, thuê mặt bằng, điện nước chung (OVERHEAD)",
        note: `${overheadVoucherCount} chứng từ chi phí chung thực tế`
      },
      {
        id: "6",
        code: "CP_BYPRODUCT",
        name: "Giảm trừ: Doanh thu bán Cám dừa thực tế (HDB)",
        category: "CREDIT_REDUCTION",
        actualAmount: -byproductSalesRevenue,
        targetAmount: -Math.round(totalCrudeOilKgProduced * 1600),
        unitRate:
          totalCrudeOilKgProduced > 0
            ? -Math.round(byproductSalesRevenue / totalCrudeOilKgProduced)
            : 0,
        targetUnitRate: -1600,
        description: "Doanh thu thực tế xuất bán Cám nâu / Cám trắng / Cám nguyên (HDB)",
        note: `${byproductVoucherCount} hóa đơn bán cám • ${byproductKgSold.toLocaleString("vi-VN")} kg đã xuất bán`
      }
    ];

    // 3. Báo cáo Kết quả Kinh doanh (P&L)
    const assets = rawAssets.map((a) => this.mapFixedAssetItem(a));
    const monthlyDepreciation = assets.reduce((sum, a) => sum + a.monthlyDepreciation, 0);
    const depreciationMonths =
      periodKey === "ALL" ? Math.max(1, distinctMonths.size) : Math.max(1, monthsCount);
    const periodDepreciation = Math.round(monthlyDepreciation * depreciationMonths);

    const totalRevenue = crudeOilRevenue + filteredOilRevenue + byproductSalesRevenue;
    const totalOperatingCost = rawMaterialCost + totalProcessingCost + overheadCost;
    const grossProfit = totalRevenue - rawMaterialCost - totalProcessingCost;
    const ebitda = totalRevenue - totalOperatingCost;
    const ebt = ebitda - periodDepreciation;
    const netMarginPct = totalRevenue > 0 ? Number(((ebt / totalRevenue) * 100).toFixed(2)) : 0;

    return {
      period: periodKey,
      kpis: {
        totalNetCost: totalNetProductionCost,
        totalCrudeOilKg: totalCrudeOilKgProduced,
        totalCrudeOilLiters: totalCrudeOilLitersProduced,
        totalRawKg: totalRawKgProcessed,
        totalByproductKg: totalByproductKgProduced,
        unitCostPerKg,
        unitCostPerLiter,
        targetUnitCost,
        unitCostVariance,
        varianceStatus,
        rawMaterialCostTotal: rawMaterialCost,
        processingCostTotal: totalProcessingCost,
        overheadCostTotal: overheadCost,
        byproductRecoveryTotal: byproductSalesRevenue,
        oilYieldRateAvg: avgYieldRate,
        batchCount: batches.length
      },
      costElements,
      pnl: {
        crudeOilRevenue,
        crudeOilKgSold,
        filteredOilRevenue,
        filteredOilKgSold,
        byproductRevenue: byproductSalesRevenue,
        byproductKgSold,
        totalRevenue,
        rawMaterialCost,
        processingCostEp,
        processingCostLoc,
        processingCostOther,
        processingCostTotal: totalProcessingCost,
        overheadCost,
        totalOperatingCost,
        grossProfit,
        ebitda,
        monthlyDepreciation,
        depreciationMonths,
        periodDepreciation,
        ebt,
        netMarginPct
      },
      vatSummary: {
        outputVatSubtotal,
        outputVatTotal,
        outputVatCount,
        inputVatSubtotal,
        inputVatTotal,
        inputVatEligible,
        inputVatPendingUnc,
        inputVatCount,
        inputVatPendingCount,
        netVatPayable: outputVatTotal - inputVatEligible,
        inputVatPendingList
      },
      recentBatches: batches.slice(0, 15).map((b) => ({
        id: b.id,
        batchCode: b.batchCode,
        batchDate: b.batchDate.toISOString().slice(0, 10),
        supplierName: b.supplierName || "Thương lái lẻ",
        rawMaterialKg: Number(b.rawMaterialKg),
        crudeOilKg: Number(b.crudeOilKg),
        crudeOilLiters: Number(b.crudeOilLiters),
        oilYieldRate: Number(b.oilYieldRate),
        rawMaterialCost: Number(b.rawMaterialCost || 0),
        processingCost: Number(b.processingCost || 0),
        totalCost: Number(b.totalCost || 0),
        unitCostPerKg: Number(b.unitCostPerKg || 0)
      }))
    };
  }

  async exportCostReportPackage(period?: string) {
    const summary = await this.getCostAccountingSummary(period);
    const purchasing = await this.listPurchasingInvoices();
    const sales = await this.listSalesInvoices();
    const suppliers = await this.getSupplierYieldPerformance();

    return {
      exportTimestamp: new Date().toISOString(),
      period: summary.period,
      workshop: {
        name: "CÔNG TY TNHH PHÚ HẢI OIL",
        taxCode: "0318999888",
        address: "Cụm Công nghiệp Long Định, Châu Thành, Bến Tre",
        manager: "Nguyễn Văn Đạt - Quản đốc Xưởng",
        currency: "VND"
      },
      summary: summary.kpis,
      costElements: summary.costElements,
      pnl: summary.pnl,
      vatSummary: summary.vatSummary,
      productionBatches: summary.recentBatches,
      supplierRankings: suppliers,
      purchasingInvoices: purchasing,
      salesInvoices: sales
    };
  }

  async listSalesInvoices(query?: {
    q?: string;
    status?: string;
    paymentStatus?: string;
    productType?: string;
  }) {
    const context = await this.ensureDefaultContext();
    const search = query?.q?.trim();

    const vouchers = await this.prisma.voucher.findMany({
      where: {
        organizationId: context.organization.id,
        voucherType: "HDB",
        ...(search
          ? {
              OR: [
                { voucherNo: { contains: search } },
                { description: { contains: search } },
                { tax_code: { contains: search } }
              ]
            }
          : {})
      },
      include: {
        lines: true
      },
      orderBy: { voucherDate: "desc" }
    });

    const voucherNos = vouchers.map((v) => v.voucherNo);
    const allPayments =
      voucherNos.length > 0
        ? await this.prisma.voucher.findMany({
            where: {
              organizationId: context.organization.id,
              reference_invoice_no: { in: voucherNos },
              voucherType: { in: ["PT", "BC"] }
            },
            select: {
              reference_invoice_no: true,
              voucherNo: true,
              voucherType: true,
              total_debit: true,
              voucherDate: true
            }
          })
        : [];

    const paymentsByInvoice = new Map<string, typeof allPayments>();
    for (const p of allPayments) {
      if (!p.reference_invoice_no) continue;
      const list = paymentsByInvoice.get(p.reference_invoice_no) ?? [];
      list.push(p);
      paymentsByInvoice.set(p.reference_invoice_no, list);
    }

    const results = [];
    for (const v of vouchers) {
      const payments = paymentsByInvoice.get(v.voucherNo) ?? [];

      const paidAmount = payments.reduce((sum, p) => sum + Number(p.total_debit || 0), 0);

      const firstLine = v.lines.find((l) => l.quantity && Number(l.quantity) > 0) || v.lines[0];
      const quantity = firstLine?.quantity ? Number(firstLine.quantity) : 0;
      const unitPrice = firstLine?.unit_price ? Number(firstLine.unit_price) : 0;
      const vatRate = (v.lines.find((l) => l.tax_rate && Number(l.tax_rate) > 0)?.tax_rate)
        ? Number(v.lines.find((l) => l.tax_rate && Number(l.tax_rate) > 0)?.tax_rate)
        : (firstLine?.tax_rate ? Number(firstLine.tax_rate) : 0);

      const productType = (v.cost_category || firstLine?.cost_category || "CRUDE_OIL") as SalesProductType;
      const productName = getSalesProductName(productType);
      const unit = "Kg";

      const subtotal = Math.round(quantity * unitPrice);
      const vatAmount = Math.round((subtotal * vatRate) / 100);
      const totalAmount = Number(v.total_debit || subtotal + vatAmount);
      const customerName = v.supplier_name || (v.description?.split("cho khách ")[1]?.split(" (")[0]) || "Khách mua dầu";

      const remainingAmount = Math.max(0, totalAmount - paidAmount);
      let paymentStatus: "PAID" | "PARTIAL" | "UNPAID" = "UNPAID";
      if (paidAmount >= totalAmount) {
        paymentStatus = "PAID";
      } else if (paidAmount > 0) {
        paymentStatus = "PARTIAL";
      }

      // Thời hạn công nợ (N ngày) & Hạn thanh toán (Due Date)
      const termDays = v.payment_term_days !== null && v.payment_term_days !== undefined ? v.payment_term_days : 15;
      const dueDateObj = v.due_date ? new Date(v.due_date) : new Date(v.voucherDate.getTime() + termDays * 86400000);
      const dueDateStr = dueDateObj.toISOString().slice(0, 10);

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const dueCompare = new Date(dueDateObj);
      dueCompare.setHours(0, 0, 0, 0);
      const diffMs = dueCompare.getTime() - today.getTime();
      const diffDays = Math.round(diffMs / 86400000);

      const isOverdue = paymentStatus !== "PAID" && diffDays < 0;
      const overdueDays = isOverdue ? Math.abs(diffDays) : 0;
      const daysUntilDue = diffDays;

      const item = {
        id: v.id,
        voucherNo: v.voucherNo,
        voucherDate: v.voucherDate.toISOString().slice(0, 10),
        dueDate: dueDateStr,
        paymentTermDays: termDays,
        isOverdue,
        overdueDays,
        daysUntilDue,
        customerName,
        taxCode: v.tax_code || undefined,
        invoiceSeries: v.invoice_series || undefined,
        invoiceTemplate: v.invoice_template || undefined,
        counterpartyAddress: v.counterparty_address || undefined,
        counterpartyIdNo: v.counterparty_id_no || undefined,
        paymentMethodLabel: v.payment_method_label || undefined,
        taxAuthorityCode: v.tax_authority_code || undefined,
        vatRateLabel: v.vat_rate_label || undefined,
        docType: (v.doc_type || "VAT_INVOICE") as "VAT_INVOICE" | "SALES_RECEIPT",
        productType,
        productName,
        unit,
        quantity,
        unitPrice,
        subtotal,
        vatRate,
        vatAmount,
        totalAmount,
        batchId: v.batch_id || undefined,
        description: v.description || undefined,
        paymentStatus,
        paidAmount,
        remainingAmount,
        paymentVouchers: payments.map((p) => ({
          voucherNo: p.voucherNo,
          voucherType: p.voucherType,
          amount: Number(p.total_debit || 0),
          date: p.voucherDate.toISOString().slice(0, 10)
        }))
      };

      if (query?.paymentStatus && query.paymentStatus !== "ALL") {
        if (query.paymentStatus === "OVERDUE") {
          if (!item.isOverdue) continue;
        } else if (item.paymentStatus !== query.paymentStatus) {
          continue;
        }
      }
      if (query?.productType && item.productType !== query.productType) continue;
      if (query?.productType && item.productType !== query.productType) continue;

      results.push(item);
    }

    return results;
  }

  async createSalesInvoice(input: CreateSalesInvoiceInput) {
    const context = await this.ensureDefaultContext();

    const voucher = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.voucher.findFirst({
        where: {
          organizationId: context.organization.id,
          voucherType: "HDB",
          voucherNo: input.voucherNo
        }
      });

      if (existing) {
        throw new ConflictException(`Số hóa đơn ${input.voucherNo} đã tồn tại trong hệ thống`);
      }

      const customerId = await this.ensureCustomer(
        tx,
        context.organization.id,
        input.customerName,
        input.taxCode,
        input.customerCode
      );

      const neededSalesAccounts = ["131", "511"];
      if (input.vatAmount && input.vatAmount > 0) {
        neededSalesAccounts.push("3331");
      }
      const salesAccountMap = await this.ensureAccountsBatch(tx, context.organization.id, neededSalesAccounts);
      const arAccountId = salesAccountMap.get("131")!;
      const revenueAccountId = salesAccountMap.get("511")!;

      const productLabel = getSalesProductName(input.productType);
      const desc = input.description || `Xuất bán ${productLabel} cho khách ${input.customerName} (${input.quantity} ${input.unit || "kg"})`;

      const termDays = input.paymentTermDays !== undefined ? input.paymentTermDays : (input.dueDate ? Math.round((new Date(input.dueDate).getTime() - new Date(input.voucherDate).getTime()) / 86400000) : 15);
      const calculatedDueDate = input.dueDate ? new Date(input.dueDate) : new Date(new Date(input.voucherDate).getTime() + (termDays || 15) * 86400000);

      const created = await tx.voucher.create({
        data: {
          id: randomUUID(),
          organizationId: context.organization.id,
          voucherType: "HDB",
          voucherNo: input.voucherNo,
          voucherDate: new Date(input.voucherDate),
          posting_date: new Date(input.voucherDate),
          due_date: calculatedDueDate,
          payment_term_days: termDays,
          currencyCode: "VND",
          exchange_rate: 1,
          status: "approved",
          approval_status: "approved",
          description: desc,
          counterparty_type: CounterpartyType.customer,
          reference_invoice_no: input.voucherNo,
          batch_id: input.batchId || null,
          doc_type: input.docType,
          cost_category: input.productType,
          invoice_series: input.invoiceSeries || null,
          invoice_template: input.invoiceTemplate || (input.docType === "VAT_INVOICE" ? "1" : "2"),
          tax_code: input.taxCode || null,
          supplier_name: input.customerName,
          counterparty_address: input.counterpartyAddress || null,
          counterparty_id_no: input.counterpartyIdNo || null,
          payment_method_label: input.paymentMethodLabel || (input.docType === "VAT_INVOICE" ? "CK" : "TM/CK"),
          tax_authority_code: input.taxAuthorityCode || null,
          vat_rate_label: input.vatRateLabel || (input.docType === "VAT_INVOICE" ? `${input.vatRate ?? 8}%` : "KCT"),
          total_debit: input.totalAmount,
          total_credit: input.totalAmount,
          createdBy: context.user.id,
          updated_by: context.user.id,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });

      const lineNow = new Date();
      const salesLines: Prisma.VoucherLineCreateManyInput[] = [
        {
          id: randomUUID(),
          voucherId: created.id,
          lineNo: 1,
          account_id: arAccountId,
          customer_id: customerId,
          debit_amount: input.totalAmount,
          credit_amount: 0,
          quantity: input.quantity,
          unit_price: input.unitPrice,
          tax_rate: input.vatRate || null,
          cost_category: input.productType,
          memo: desc,
          created_at: lineNow
        },
        {
          id: randomUUID(),
          voucherId: created.id,
          lineNo: 2,
          account_id: revenueAccountId,
          customer_id: customerId,
          debit_amount: 0,
          credit_amount: input.subtotal,
          quantity: input.quantity,
          unit_price: input.unitPrice,
          tax_rate: input.vatRate || null,
          cost_category: input.productType,
          memo: `Doanh thu xuất bán ${productLabel}`,
          created_at: lineNow
        }
      ];

      if (input.vatAmount && input.vatAmount > 0) {
        salesLines.push({
          id: randomUUID(),
          voucherId: created.id,
          lineNo: 3,
          account_id: salesAccountMap.get("3331")!,
          customer_id: customerId,
          debit_amount: 0,
          credit_amount: input.vatAmount,
          tax_rate: input.vatRate || null,
          cost_category: input.productType,
          memo: `Thuế GTGT đầu ra HĐ ${input.voucherNo}`,
          created_at: lineNow
        });
      }

      await tx.voucherLine.createMany({ data: salesLines });

      await this.createAuditEvent(tx, {
        organizationId: context.organization.id,
        actorUserId: context.user.id,
        entityName: "sales_invoice",
        entityId: created.id,
        action: "sales_invoice_created",
        afterPayload: {
          voucherNo: created.voucherNo,
          docType: input.docType,
          totalAmount: input.totalAmount,
          customerName: input.customerName
        }
      });

      return created;
    });

    return voucher;
  }

  async createPaymentForSalesInvoice(
    voucherId: string,
    input: {
      paymentChannel: "cash" | "bank";
      amount?: number;
      paymentDate?: string;
      cashBookCode?: string;
      bankAccountCode?: string;
      description?: string;
    }
  ) {
    const context = await this.ensureDefaultContext();

    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.voucher.findUnique({
        where: { id: voucherId },
        include: { lines: true }
      });

      if (!invoice) {
        throw new NotFoundException("Không tìm thấy hóa đơn bán hàng");
      }

      // 1. Tính tổng số tiền đã thanh toán trước đó
      const existingPayments = await tx.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          reference_invoice_no: invoice.voucherNo,
          voucherType: { in: ["PT", "BC"] }
        },
        select: { total_debit: true }
      });

      const alreadyPaid = existingPayments.reduce((sum, p) => sum + Number(p.total_debit || 0), 0);
      const invoiceTotal = Number(invoice.total_debit || 0);
      const remaining = Math.max(0, invoiceTotal - alreadyPaid);

      if (remaining <= 0) {
        throw new BadRequestException("Hóa đơn này đã được thanh toán đủ toàn bộ công nợ");
      }

      // Số tiền thu đợt này (mặc định thu hết phần còn lại nếu không nhập hoặc nhập lớn hơn)
      const paymentAmount = input.amount && input.amount > 0 ? Math.min(input.amount, remaining) : remaining;

      const receiptVoucherType = input.paymentChannel === "cash" ? "PT" : "BC";
      const existingReceipts = await tx.voucher.count({
        where: {
          organizationId: context.organization.id,
          voucherType: receiptVoucherType
        }
      });
      const voucherNo = `${receiptVoucherType}-${String(existingReceipts + 1).padStart(4, "0")}`;

      const assetAccountCode = input.paymentChannel === "cash" ? "1111" : "1121";
      const receiptAccountMap = await this.ensureAccountsBatch(tx, context.organization.id, ["131", assetAccountCode]);
      const arAccountId = receiptAccountMap.get("131")!;
      const assetAccountId = receiptAccountMap.get(assetAccountCode)!;

      const payDate = input.paymentDate ? new Date(input.paymentDate) : new Date();
      const isFull = paymentAmount >= remaining;
      const paymentSeq = existingPayments.length + 1;
      const desc = input.description || (isFull
        ? `Thu tiền bán hàng theo hóa đơn ${invoice.voucherNo} từ khách ${invoice.supplier_name || ""}`
        : `Thu tiền bán hàng (Đợt ${paymentSeq}) theo hóa đơn ${invoice.voucherNo} từ khách ${invoice.supplier_name || ""}`);

      const cashBookId = input.paymentChannel === "cash"
        ? await this.ensureCashBook(tx, context.organization.id, "QUY-XUONG")
        : null;
      const bankAccountId = input.paymentChannel === "bank"
        ? await this.ensureBankAccount(tx, context.organization.id, "VCB-001", context.organization.name)
        : null;

      const paymentVoucher = await tx.voucher.create({
        data: {
          id: randomUUID(),
          organizationId: context.organization.id,
          voucherType: receiptVoucherType,
          voucherNo,
          voucherDate: payDate,
          posting_date: payDate,
          currencyCode: "VND",
          exchange_rate: 1,
          status: "approved",
          approval_status: "approved",
          description: desc,
          payment_channel: input.paymentChannel === "cash" ? PaymentChannel.cash : PaymentChannel.bank,
          cash_book_id: cashBookId,
          bank_account_id: bankAccountId,
          counterparty_type: CounterpartyType.customer,
          reference_invoice_no: invoice.voucherNo,
          total_debit: paymentAmount,
          total_credit: paymentAmount,
          supplier_name: invoice.supplier_name,
          tax_code: invoice.tax_code,
          invoice_series: invoice.invoice_series,
          createdBy: context.user.id,
          updated_by: context.user.id,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });

      const lineNow = new Date();
      await tx.voucherLine.createMany({
        data: [
          {
            id: randomUUID(),
            voucherId: paymentVoucher.id,
            lineNo: 1,
            account_id: assetAccountId,
            debit_amount: paymentAmount,
            credit_amount: 0,
            memo: desc,
            created_at: lineNow
          },
          {
            id: randomUUID(),
            voucherId: paymentVoucher.id,
            lineNo: 2,
            account_id: arAccountId,
            debit_amount: 0,
            credit_amount: paymentAmount,
            memo: `Cấn trừ công nợ phải thu HĐ ${invoice.voucherNo} (Đợt ${paymentSeq})`,
            created_at: lineNow
          }
        ]
      });

      await this.createAuditEvent(tx, {
        organizationId: context.organization.id,
        actorUserId: context.user.id,
        entityName: "Voucher",
        entityId: paymentVoucher.id,
        action: "SALES_PAYMENT_RECEIVED",
        afterPayload: {
          paymentVoucherNo: paymentVoucher.voucherNo,
          invoiceNo: invoice.voucherNo,
          channel: input.paymentChannel,
          amount: paymentAmount
        }
      });

      return paymentVoucher;
    });
  }

  // ==========================================
  // CAPITAL INVESTMENT, CAPEX & FEASIBILITY
  // ==========================================

  private mapFixedAssetItem(a: any) {
    const origCost = Number(a.original_cost || 0);
    const resVal = Number(a.residual_value || 0);
    const usefulMonths = a.useful_life_months || 60;
    const monthlyDeprec = usefulMonths > 0 ? (origCost - resVal) / usefulMonths : 0;

    const acqDate = new Date(a.acquisition_date);
    const now = new Date();
    const monthsElapsed = Math.max(0, (now.getFullYear() - acqDate.getFullYear()) * 12 + (now.getMonth() - acqDate.getMonth()) + 1);
    const accumDeprec = Math.min(origCost - resVal, Math.round(monthlyDeprec * monthsElapsed));
    const bookVal = Math.max(resVal, origCost - accumDeprec);

    return {
      id: a.id,
      assetCode: a.asset_code,
      assetName: a.asset_name,
      category: a.asset_category as any,
      acquisitionDate: a.acquisition_date.toISOString().slice(0, 10),
      originalCost: origCost,
      residualValue: resVal,
      usefulLifeMonths: usefulMonths,
      monthlyDepreciation: Math.round(monthlyDeprec),
      accumulatedDepreciation: accumDeprec,
      currentBookValue: bookVal,
      supplierOrBrand: a.source_record_id || "Bến Tre Cơ Khí",
      status: (a.status as any) || "ACTIVE",
      notes: a.depreciation_method || ""
    };
  }

  private mapCapitalContributionItem(v: any) {
    return {
      id: v.id,
      contributionNo: v.voucherNo,
      contributionDate: v.voucherDate.toISOString().slice(0, 10),
      shareholderId: v.source_record_id || "SH-DEFAULT",
      shareholderName: v.supplier_name || "Cổ đông sáng lập",
      amount: Number(v.total_debit || 0),
      capitalType: (v.cost_category as any) || "INITIAL_CAPEX",
      paymentMethod: (v.payment_channel === "bank" ? "BANK" : "CASH") as any,
      bankAccount: v.bank_account_id || "Vietcombank Bến Tre",
      purpose: v.description || "Góp vốn thành lập xưởng ép dầu",
      verifiedBy: "Kế toán trưởng",
      status: "COMPLETED" as const
    };
  }

  async getCapitalFeasibilitySummary() {
    const context = await this.ensureDefaultContext();

    // Chạy song song 4 nhánh độc lập thay vì tuần tự
    const [rawAssets, contributionVouchers, costSummary, salesInvoices] = await Promise.all([
      this.prisma.fixed_assets.findMany({
        where: { organization_id: context.organization.id },
        orderBy: { acquisition_date: "asc" }
      }),
      this.prisma.voucher.findMany({
        where: {
          organizationId: context.organization.id,
          voucherType: { in: ["GOP_VON", "BC_VON"] }
        },
        orderBy: { voucherDate: "asc" }
      }),
      this.getCostAccountingSummary(),
      this.listSalesInvoices()
    ]);

    const assets = rawAssets.map((a) => this.mapFixedAssetItem(a));
    const contributions = contributionVouchers.map((v) => this.mapCapitalContributionItem(v));

    // 3. Danh sách cổ đông tổng hợp
    const shareholderMap = new Map<string, {
      id: string;
      code: string;
      name: string;
      role: "FOUNDER" | "INVESTOR" | "OPERATOR";
      percentage: number;
      committed: number;
      contributed: number;
      phone: string;
      joinDate: string;
    }>();

    // Default base shareholders nếu chưa có
    const defaultShareholders = [
      { id: "SH-01", code: "CD-01", name: "Nguyễn Văn Đạt (Quản đốc)", role: "FOUNDER" as const, percentage: 45, committed: 1800000000, contributed: 0, phone: "0918.234.567", joinDate: "2026-06-01" },
      { id: "SH-02", code: "CD-02", name: "Trần Minh Quang (Đầu tư)", role: "INVESTOR" as const, percentage: 35, committed: 1400000000, contributed: 0, phone: "0903.888.999", joinDate: "2026-06-01" },
      { id: "SH-03", code: "CD-03", name: "Lê Hoàng Phúc (Vận hành & Kỹ thuật)", role: "OPERATOR" as const, percentage: 20, committed: 800000000, contributed: 0, phone: "0987.654.321", joinDate: "2026-06-01" }
    ];

    defaultShareholders.forEach(s => shareholderMap.set(s.name, { ...s }));

    contributions.forEach(c => {
      let sh = shareholderMap.get(c.shareholderName);
      if (!sh) {
        sh = {
          id: c.shareholderId,
          code: `CD-${shareholderMap.size + 1}`,
          name: c.shareholderName,
          role: "INVESTOR",
          percentage: 0,
          committed: c.amount,
          contributed: 0,
          phone: "0900.000.000",
          joinDate: c.contributionDate
        };
        shareholderMap.set(c.shareholderName, sh);
      }
      sh.contributed += c.amount;
    });

    const shareholders = Array.from(shareholderMap.values()).map(s => ({
      id: s.id,
      shareholderCode: s.code,
      name: s.name,
      role: s.role,
      ownershipPercentage: s.percentage,
      committedCapital: s.committed,
      contributedCapital: s.contributed,
      remainingCapital: Math.max(0, s.committed - s.contributed),
      phoneNumber: s.phone,
      joinDate: s.joinDate,
      notes: "Cổ đông tham gia từ giai đoạn chuẩn bị mặt bằng & dây chuyền ép dầu"
    }));

    // 4. Tính toán tổng hợp từ dữ liệu hoạt động thực tế đã tải song song ở trên

    const totalCapexInvested = assets.reduce((sum, a) => sum + a.originalCost, 0);
    const totalWorkingCapitalInjected = contributions
      .filter(c => c.capitalType === "WORKING_CAPITAL")
      .reduce((sum, c) => sum + c.amount, 0);
    const totalCapitalContributed = contributions.reduce((sum, c) => sum + c.amount, 0);
    const totalCapitalCommitted = shareholders.reduce((sum, s) => sum + s.committedCapital, 0);

    const monthlyDepreciationTotal = assets.reduce((sum, a) => sum + a.monthlyDepreciation, 0);

    // Tổng doanh thu thực tế đã xuất bán
    const totalRevenue = salesInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0);

    // Chi phí vận hành thực tế
    const totalOperatingExpense = (costSummary.kpis.rawMaterialCostTotal || 0) +
      (costSummary.kpis.processingCostTotal || 0) +
      (costSummary.kpis.overheadCostTotal || 0);

    const grossProfit = totalRevenue - totalOperatingExpense;
    const operatingProfit = grossProfit; // EBITDA
    // Trừ khấu hao tích lũy trong 3 tháng vận hành thực tế
    const threeMonthsDepreciation = monthlyDepreciationTotal * 3;
    const netProfit = operatingProfit - threeMonthsDepreciation;

    // Phân bổ khấu hao trên mỗi kg dầu dừa
    const totalCrudeOilKg = costSummary.kpis.totalCrudeOilKg || 1;
    const depreciationPerKgCrudeOil = Math.round(threeMonthsDepreciation / totalCrudeOilKg);

    // Chỉ số hiệu quả kinh doanh & Điểm hòa vốn
    const investedBase = Math.max(totalCapexInvested, 1);
    const roiPercentage = Number(((netProfit / investedBase) * 100).toFixed(2));

    // Điểm hòa vốn: Giả định biên đóng góp (Contribution Margin) trên mỗi kg cơm dừa
    // Giá bán dầu bình quân ~ 32.500 đ/kg dầu thô, tỷ lệ thu hồi ~ 21.4% => 1 kg cơm dừa cho ra ~ 6.955 đ doanh thu dầu + bã dừa
    // Chi phí biến đổi (mua dừa + điện ép) ~ 4.200 + 1.100 = 5.300 đ/kg cơm dừa
    // Biên đóng góp trên 1 kg cơm dừa ~ 1.655 đ/kg
    const contributionMarginPerKgRaw = 1655;
    const fixedCostsMonthly = monthlyDepreciationTotal + (costSummary.kpis.overheadCostTotal / 3 || 35000000);
    const breakEvenMonthlyKgRaw = Math.round(fixedCostsMonthly / contributionMarginPerKgRaw);
    const breakEvenMonthlyKgOil = Math.round(breakEvenMonthlyKgRaw * 0.214);
    const breakEvenMonthlyRevenue = Math.round(breakEvenMonthlyKgOil * 32500 + breakEvenMonthlyKgRaw * 0.73 * 1250);

    // So sánh công suất thực tế/tháng hiện tại
    const currentMonthlyRawAvg = Math.round((costSummary.kpis.totalRawKg || 346200) / 3);
    const currentMonthlyCapacityRate = Number(((currentMonthlyRawAvg / breakEvenMonthlyKgRaw) * 100).toFixed(1));

    // Dự phóng thời gian hoàn vốn
    // Lợi nhuận ròng bình quân/tháng = netProfit / 3
    const avgMonthlyNetProfit = Math.max(1, netProfit / 3);
    const estimatedPaybackMonths = Number((totalCapexInvested / avgMonthlyNetProfit).toFixed(1));
    const estimatedPaybackYears = Number((estimatedPaybackMonths / 12).toFixed(2));
    const capitalRecoveredToDate = Math.max(0, netProfit);
    const capitalRecoveryRate = Number(((capitalRecoveredToDate / investedBase) * 100).toFixed(1));

    return {
      feasibility: {
        totalCapexInvested,
        totalWorkingCapitalInjected,
        totalCapitalContributed,
        totalCapitalCommitted,
        monthlyDepreciationTotal,
        depreciationPerKgCrudeOil,
        totalRevenue,
        totalOperatingExpense,
        grossProfit,
        operatingProfit,
        netProfit,
        roiPercentage,
        breakEvenMonthlyKgRaw,
        breakEvenMonthlyKgOil,
        breakEvenMonthlyRevenue,
        currentMonthlyCapacityRate,
        estimatedPaybackMonths,
        estimatedPaybackYears,
        capitalRecoveredToDate,
        capitalRecoveryRate
      },
      assets,
      shareholders,
      contributions
    };
  }

  async listCapitalAssets(category?: string) {
    const context = await this.ensureDefaultContext();
    const rawAssets = await this.prisma.fixed_assets.findMany({
      where: {
        organization_id: context.organization.id,
        ...(category && category !== "ALL" ? { asset_category: category } : {})
      },
      orderBy: { acquisition_date: "asc" }
    });
    return rawAssets.map((a) => this.mapFixedAssetItem(a));
  }

  async createCapitalAsset(input: CreateCapitalAssetInput) {
    const context = await this.ensureDefaultContext();
    const existing = await this.prisma.fixed_assets.findFirst({
      where: {
        organization_id: context.organization.id,
        asset_code: input.assetCode
      }
    });

    if (existing) {
      throw new ConflictException(`Mã tài sản ${input.assetCode} đã tồn tại trong hệ thống`);
    }

    const created = await this.prisma.fixed_assets.create({
      data: {
        id: randomUUID(),
        organization_id: context.organization.id,
        asset_code: input.assetCode,
        asset_name: input.assetName,
        asset_category: input.category,
        acquisition_date: new Date(input.acquisitionDate),
        original_cost: input.originalCost,
        residual_value: input.residualValue || 0,
        useful_life_months: input.usefulLifeMonths,
        depreciation_method: input.notes || "Đường thẳng (Straight-line)",
        status: "ACTIVE",
        source_record_id: input.supplierOrBrand || "Bến Tre Cơ Khí",
        created_at: new Date(),
        updated_at: new Date()
      }
    });

    await this.createAuditEvent(this.prisma, {
      organizationId: context.organization.id,
      actorUserId: context.user.id,
      entityName: "FixedAsset",
      entityId: created.id,
      action: "FIXED_ASSET_CREATED",
      afterPayload: { assetCode: created.asset_code, assetName: created.asset_name, originalCost: Number(created.original_cost) }
    });

    return created;
  }

  async updateCapitalAsset(id: string, input: Partial<CreateCapitalAssetInput>) {
    const context = await this.ensureDefaultContext();
    const existing = await this.prisma.fixed_assets.findFirst({
      where: {
        id,
        organization_id: context.organization.id
      }
    });

    if (!existing) {
      throw new NotFoundException(`Không tìm thấy tài sản với ID ${id}`);
    }

    const updated = await this.prisma.fixed_assets.update({
      where: { id },
      data: {
        asset_name: input.assetName !== undefined ? input.assetName : existing.asset_name,
        asset_category: input.category !== undefined ? input.category : existing.asset_category,
        acquisition_date: input.acquisitionDate ? new Date(input.acquisitionDate) : existing.acquisition_date,
        original_cost: input.originalCost !== undefined ? input.originalCost : existing.original_cost,
        residual_value: input.residualValue !== undefined ? input.residualValue : existing.residual_value,
        useful_life_months: input.usefulLifeMonths !== undefined ? Number(input.usefulLifeMonths) : existing.useful_life_months,
        source_record_id: input.supplierOrBrand !== undefined ? input.supplierOrBrand : existing.source_record_id,
        depreciation_method: input.notes !== undefined ? input.notes : existing.depreciation_method,
        updated_at: new Date()
      }
    });

    await this.createAuditEvent(this.prisma, {
      organizationId: context.organization.id,
      actorUserId: context.user.id,
      entityName: "FixedAsset",
      entityId: updated.id,
      action: "FIXED_ASSET_UPDATED",
      beforePayload: { assetName: existing.asset_name, originalCost: Number(existing.original_cost) },
      afterPayload: { assetName: updated.asset_name, originalCost: Number(updated.original_cost) }
    });

    return updated;
  }

  async listShareholders() {
    const summary = await this.getCapitalFeasibilitySummary();
    return summary.shareholders;
  }

  async createShareholder(input: CreateShareholderInput) {
    return {
      id: randomUUID(),
      ...input,
      contributedCapital: 0,
      remainingCapital: input.committedCapital
    };
  }

  async listCapitalContributions() {
    const context = await this.ensureDefaultContext();
    const contributionVouchers = await this.prisma.voucher.findMany({
      where: {
        organizationId: context.organization.id,
        voucherType: { in: ["GOP_VON", "BC_VON"] }
      },
      orderBy: { voucherDate: "asc" }
    });
    return contributionVouchers.map((v) => this.mapCapitalContributionItem(v));
  }

  async createCapitalContribution(input: CreateCapitalContributionInput) {
    const context = await this.ensureDefaultContext();
    const voucherType = input.paymentMethod === "BANK" ? "BC_VON" : "GOP_VON";

    const created = await this.prisma.voucher.create({
      data: {
        id: randomUUID(),
        organizationId: context.organization.id,
        voucherType: voucherType,
        voucherNo: input.contributionNo,
        voucherDate: new Date(input.contributionDate),
        status: "posted",
        approval_status: "approved",
        description: input.purpose,
        total_debit: input.amount,
        total_credit: input.amount,
        supplier_name: input.shareholderId,
        cost_category: input.capitalType,
        payment_channel: input.paymentMethod === "BANK" ? "bank" : "cash",
        source_record_id: input.shareholderId,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });

    await this.createAuditEvent(this.prisma, {
      organizationId: context.organization.id,
      actorUserId: context.user.id,
      entityName: "CapitalContribution",
      entityId: created.id,
      action: "CAPITAL_CONTRIBUTION_CREATED",
      afterPayload: { voucherNo: created.voucherNo, amount: Number(created.total_debit), shareholder: input.shareholderId }
    });

    return created;
  }
}


type BaseLineInput = {
  debitAccount: string;
  debitDimension1?: string;
  creditAccount: string;
  creditDimension1?: string;
  amount: number;
  description: string;
};

type CreateVoucherInput = {
  voucherType: string;
  voucherNo: string;
  voucherDate: string;
  currency: string;
  counterpartyCode?: string;
  counterpartyName?: string;
  content: string;
  amount: number;
  status: "draft" | "pending_approval" | "approved" | "posted" | "voided";
  createdBy: string;
  lines: BaseLineInput[];
};

type CashVoucherLineInput = BaseLineInput;

type CreateCashVoucherInput = Omit<VoucherRecord, "id" | "updatedAt" | "lines" | "voucherType"> & {
  voucherType: CashVoucherType;
  paymentChannel: "cash" | "bank";
  lines: CashVoucherLineInput[];
};

type ImportBankStatementInput = Pick<BankStatementRecord, "statementNo" | "bankAccountCode" | "statementDate" | "openingBalance" | "closingBalance"> & {
  sourceName?: string;
  lines: Array<Pick<BankStatementLineRecord, "transactionDate" | "referenceNo" | "description" | "debitAmount" | "creditAmount"> & { amount?: number }>;
};

type MatchReconciliationInput = {
  voucherId: string;
  bankStatementLineId: string;
  matchedAmount: number;
  note?: string;
};

export type PurchasingAttachmentInput = {
  fileName: string;
  originalName: string;
  fileUrl: string;
  storageKey?: string;
  mimeType: string;
  size: number;
  fileHash?: string;
};

export type CreatePurchasingInvoiceInput = {
  docType: "PURCHASE_SLIP" | "VAT_INVOICE";
  voucherNo: string;
  voucherDate: string;
  supplierName: string;
  supplierCode?: string;
  traderType?: "REGULAR" | "WALK_IN" | "VENDOR";
  supplierPhone?: string;
  supplierAddress?: string;
  taxCode?: string;
  counterpartyAddress?: string;
  counterpartyIdNo?: string;
  paymentMethodLabel?: string;
  taxAuthorityCode?: string;
  vatRateLabel?: string;
  invoiceSeries?: string;
  invoiceTemplate?: string;
  costCategory: "RAW_MATERIAL" | "PROCESSING" | "OVERHEAD";
  processStage?: "EP" | "LOC" | "DONG_PHUY";
  allocationMode: "BATCH" | "PERIOD";
  batchId?: string;
  vehiclePlate?: string;
  grossWeightKg?: number;
  tareWeightKg?: number;
  netWeightKg?: number;
  unitPrice?: number;
  handlingFee?: number;
  subtotal: number;
  vatRate?: number;
  vatAmount?: number;
  totalAmount: number;
  description?: string;
  createdBy?: string;
  paymentTermDays?: number;
  dueDate?: string;
  attachments?: PurchasingAttachmentInput[];
};




export type CreateProductionBatchInput = {
  batchCode: string;
  batchDate: string;
  supplierName?: string;
  supplierId?: string;
  rawMaterialKg: number;
  crudeOilKg: number;
  byproductKg?: number;
  rawMaterialCost?: number;
  processingCost?: number;
  overheadCost?: number;
  byproductRecovery?: number;
  status?: "IN_PROGRESS" | "COMPLETED";
  notes?: string;
  createdBy?: string;
};

export type SalesProductType =
  | "CRUDE_OIL"
  | "FILTERED_OIL"
  | "BYPRODUCT"
  | "MEAL_BROWN"
  | "MEAL_WHITE"
  | "MEAL_WHOLE";

export function getSalesProductName(type: SalesProductType): string {
  switch (type) {
    case "CRUDE_OIL": return "Dầu dừa thô";
    case "FILTERED_OIL": return "Dầu dừa lọc";
    case "MEAL_BROWN": return "Cám dừa nâu";
    case "MEAL_WHITE": return "Cám dừa trắng";
    case "MEAL_WHOLE": return "Cám dừa nguyên";
    case "BYPRODUCT":
    default:
      return "Cám dừa thành phẩm";
  }
}

export type CreateSalesInvoiceInput = {
  docType: "VAT_INVOICE" | "SALES_RECEIPT";
  voucherNo: string;
  voucherDate: string;
  customerName: string;
  customerCode?: string;
  taxCode?: string;
  counterpartyAddress?: string;
  counterpartyIdNo?: string;
  paymentMethodLabel?: string;
  taxAuthorityCode?: string;
  vatRateLabel?: string;
  invoiceSeries?: string;
  invoiceTemplate?: string;
  productType: SalesProductType;
  batchId?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  subtotal: number;
  vatRate?: number;
  vatAmount?: number;
  totalAmount: number;
  description?: string;
  createdBy?: string;
  paymentTermDays?: number;
  dueDate?: string;
};

export type CreateCapitalAssetInput = {
  assetCode: string;
  assetName: string;
  category: "MACHINERY" | "INFRASTRUCTURE" | "STORAGE_TANK" | "VEHICLE_SCALE" | "OFFICE_TECH";
  acquisitionDate: string;
  originalCost: number;
  residualValue?: number;
  usefulLifeMonths: number;
  supplierOrBrand?: string;
  notes?: string;
};

export type CreateShareholderInput = {
  shareholderCode: string;
  name: string;
  role: "FOUNDER" | "INVESTOR" | "OPERATOR";
  ownershipPercentage: number;
  committedCapital: number;
  phoneNumber?: string;
  joinDate: string;
  notes?: string;
};

export type CreateCapitalContributionInput = {
  contributionNo: string;
  contributionDate: string;
  shareholderId: string;
  amount: number;
  capitalType: "INITIAL_CAPEX" | "WORKING_CAPITAL" | "EXPANSION_CAPEX";
  paymentMethod: "BANK" | "CASH" | "ASSET";
  bankAccount?: string;
  purpose: string;
};




