import { useEffect, useRef, useState } from "react";
import type { CostCategory, DocType, ProcessStage, AllocationMode, PurchasingInvoiceItem, PurchasingAttachmentItem, TraderSupplierItem, TraderType } from "@domain/types";
import { AppShell } from "../components/app-shell";
import { AppIcon } from "../components/icons";
import { HelpTooltip } from "../components/help-tooltip";
import { fetchApi, postApi } from "../lib/api";
import { Pagination } from "../components/pagination";
import { PeriodFilter, PeriodFilterValue, filterByPeriod } from "../components/period-filter";
import { LegalInvoicePrintModal, type LegalPrintDocumentData } from "../components/legal-invoice-print-modal";
import { numberToVietnameseWords } from "../lib/vn-money-words";

const currency = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0
});

type FormState = {
  docType: DocType;
  voucherNo: string;
  voucherDate: string;
  supplierName: string;
  supplierCode: string;
  taxCode: string;
  counterpartyAddress: string;
  counterpartyIdNo: string;
  paymentMethodLabel: string;
  taxAuthorityCode: string;
  vatRateLabel: string;
  invoiceSeries: string;
  invoiceTemplate: string;
  costCategory: CostCategory;
  processStage: ProcessStage;
  allocationMode: AllocationMode;
  batchId: string;
  vehiclePlate: string;
  grossWeightKg: string;
  tareWeightKg?: string;
  netWeightKg: string;
  unitPrice: string;
  handlingFee: string;
  subtotal: string;
  vatRate: string;
  vatAmount: string;
  totalAmount: string;
  description: string;
  attachmentFileName: string;
};

const INITIAL_FORM: FormState = {
  docType: "PURCHASE_SLIP",
  voucherNo: `PCN-${new Date().toISOString().slice(0, 7).replace("-", "")}-001`,
  voucherDate: new Date().toISOString().slice(0, 10),
  supplierName: "Thương lái Ba Dừa (Bến Tre)",
  supplierCode: "TL-BADUA",
  taxCode: "",
  counterpartyAddress: "Xã Tân Phú, Huyện Châu Thành, Bến Tre",
  counterpartyIdNo: "",
  paymentMethodLabel: "TM",
  taxAuthorityCode: "",
  vatRateLabel: "8%",
  invoiceSeries: "",
  invoiceTemplate: "",
  costCategory: "RAW_MATERIAL",
  processStage: "EP",
  allocationMode: "BATCH",
  batchId: "",
  vehiclePlate: "71C-123.45",
  grossWeightKg: "12500",
  netWeightKg: "12500",
  unitPrice: "4200",
  handlingFee: "1000000",
  subtotal: "52500000",
  vatRate: "0",
  vatAmount: "0",
  totalAmount: "53500000",
  description: "Thu mua cơm dừa tươi xe 71C-123.45 từ thương lái Ba Dừa Bến Tre",
  attachmentFileName: ""
};

export default function PurchasingScreen() {
  const [invoices, setInvoices] = useState<PurchasingInvoiceItem[]>([]);
  const [taxLookupLoading, setTaxLookupLoading] = useState(false);
  const [taxLookupError, setTaxLookupError] = useState<string | null>(null);
  const [taxLookupSuccess, setTaxLookupSuccess] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  
  // Duplicate check state
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [isCheckingDuplicate, setIsCheckingDuplicate] = useState(false);

  // Trader classification (Mối quen vs Mối vãng lai) + Zalo
  const [suppliersList, setSuppliersList] = useState<TraderSupplierItem[]>([]);
  const [traderMode, setTraderMode] = useState<"REGULAR" | "WALK_IN">("REGULAR");
  const [printDoc, setPrintDoc] = useState<LegalPrintDocumentData | null>(null);
  const [walkInPhone, setWalkInPhone] = useState("");
  const [isMobileDevice, setIsMobileDevice] = useState(false);

  // Real File Upload state
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [fileUploadError, setFileUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Detail & Preview Modals
  const [detailInvoice, setDetailInvoice] = useState<PurchasingInvoiceItem | null>(null);
  const [drawerEditMode, setDrawerEditMode] = useState(false);
  const [drawerEditForm, setDrawerEditForm] = useState({
    supplierName: "",
    voucherDate: "",
    costCategory: "RAW_MATERIAL" as CostCategory,
    allocationMode: "BATCH" as AllocationMode,
    netWeightKg: "",
    unitPrice: "",
    totalAmount: "",
    description: ""
  });
  const [drawerUploading, setDrawerUploading] = useState(false);
  const [drawerSaving, setDrawerSaving] = useState(false);
  const drawerFileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewFile, setPreviewFile] = useState<{ url: string; name: string; mimeType: string; isObjectUrl?: boolean } | null>(null);

  // Period and Pagination state
  const [period, setPeriod] = useState<PeriodFilterValue>("3M");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Filters
  const [filterQuery, setFilterQuery] = useState("");
  const [filterDocType, setFilterDocType] = useState<string>("ALL");
  const [filterCostCategory, setFilterCostCategory] = useState<string>("ALL");
  const [filterPaymentStatus, setFilterPaymentStatus] = useState<string>("ALL");

  async function loadSuppliersList() {
    try {
      const data = await fetchApi<TraderSupplierItem[]>("/suppliers");
      setSuppliersList(Array.isArray(data) ? data : []);
    } catch {}
  }

  function normalizeZaloPhone(phone?: string): string {
    if (!phone) return "";
    const digits = phone.replace(/[^0-9]/g, "");
    if (digits.startsWith("84") && digits.length >= 10) return "0" + digits.slice(2);
    return digits;
  }

  // Load invoices
  async function loadInvoices() {
    try {
      setIsLoading(true);
      const data = await fetchApi<PurchasingInvoiceItem[]>("/purchasing/invoices");
      setInvoices(data);
      if (data && data.length > 0) {
        setForm((prev) => {
          if (prev.voucherNo === INITIAL_FORM.voucherNo) {
            const nextSeq = data.length + 1;
            return {
              ...prev,
              voucherNo: `PCN-${new Date().toISOString().slice(0, 7).replace("-", "")}-${String(nextSeq).padStart(3, "0")}`
            };
          }
          return prev;
        });
      }
    } catch (err: any) {
      console.error("Could not load invoices:", err);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadInvoices();
    loadSuppliersList();
    setIsMobileDevice(/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent));
  }, []);

  // Debounced duplicate check
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!form.voucherNo.trim()) {
        setDuplicateWarning(null);
        return;
      }

      try {
        setIsCheckingDuplicate(true);
        const queryParams = new URLSearchParams({
          docType: form.docType,
          invoiceNo: form.voucherNo.trim(),
          ...(form.docType === "VAT_INVOICE" ? {
            taxCode: form.taxCode.trim(),
            series: form.invoiceSeries.trim()
          } : {})
        });

        const res = await fetchApi<{ isDuplicate: boolean; message?: string }>(`/purchasing/check-duplicate?${queryParams.toString()}`);
        if (res.isDuplicate) {
          setDuplicateWarning(res.message || "Cảnh báo: Chứng từ này đã tồn tại trong CSDL!");
        } else {
          setDuplicateWarning(null);
        }
      } catch (err) {
        console.warn("Check duplicate error:", err);
      } finally {
        setIsCheckingDuplicate(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [form.voucherNo, form.invoiceSeries, form.taxCode, form.docType]);

  // Recalculate weights & amounts when form changes
  const handleLookupSupplierTaxCode = async (codeToLookup?: string) => {
    const rawCode = (codeToLookup !== undefined ? codeToLookup : form.taxCode || "").trim().replace(/[^0-9-]/g, "");
    if (!rawCode || rawCode.length < 8) {
      setTaxLookupError("Mã số thuế cần ít nhất 8-10 chữ số.");
      setTaxLookupSuccess(null);
      return;
    }

    try {
      setTaxLookupLoading(true);
      setTaxLookupError(null);
      setTaxLookupSuccess(null);

      const res = await fetch(`http://localhost:4000/api/tax-lookup/${rawCode}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || "Không tìm thấy thông tin mã số thuế này.");
      }

      const data = await res.json();
      if (data && data.name) {
        handleFormChange({ supplierName: data.name, taxCode: data.taxCode || rawCode });
        setTaxLookupSuccess(`Đã nhận diện: ${data.name}`);
      } else {
        throw new Error("Không tìm thấy tên doanh nghiệp.");
      }
    } catch (err: any) {
      setTaxLookupError(err.message || "Lỗi tra cứu mã số thuế.");
      setTaxLookupSuccess(null);
    } finally {
      setTaxLookupLoading(false);
    }
  };

  function handleFormChange(patch: Partial<FormState>) {
    setForm((prev) => {
      const next = { ...prev, ...patch };

      // Handle category change presets
      if (patch.costCategory && patch.costCategory !== prev.costCategory) {
        if (patch.costCategory === "OVERHEAD") {
          next.allocationMode = "PERIOD";
          next.processStage = "LOC";
          if (prev.supplierName.includes("Ba Dừa") || !prev.supplierName) {
            next.supplierName = "Nhà hàng Sông Quê (Tiếp khách)";
          }
          if (prev.description.includes("Thu mua cơm dừa") || !prev.description) {
            next.description = "Cơm trưa tiếp đoàn thương lái Bến Tre & đối tác vận chuyển";
          }
          next.totalAmount = prev.totalAmount === "53500000" ? "1200000" : prev.totalAmount;
          next.subtotal = next.totalAmount;
          next.netWeightKg = "";
          next.grossWeightKg = "";
          next.unitPrice = "";
          next.handlingFee = "";
        } else if (patch.costCategory === "PROCESSING") {
          next.allocationMode = "PERIOD";
          next.processStage = "EP";
          if (prev.supplierName.includes("Ba Dừa") || prev.supplierName.includes("Nhà hàng")) {
            next.supplierName = "Công ty Điện Lực Bến Tre";
          }
          if (prev.description.includes("Thu mua") || prev.description.includes("Cơm trưa")) {
            next.description = "Tiền điện 3 pha máy ép & lọc dầu T11/2026";
          }
          next.totalAmount = prev.totalAmount === "53500000" || prev.totalAmount === "1200000" ? "18500000" : prev.totalAmount;
          next.subtotal = next.totalAmount;
          next.netWeightKg = "";
          next.grossWeightKg = "";
          next.unitPrice = "";
          next.handlingFee = "";
        } else if (patch.costCategory === "RAW_MATERIAL") {
          next.allocationMode = "BATCH";
          next.supplierName = "Thương lái Ba Dừa (Bến Tre)";
          next.netWeightKg = "12500";
          next.grossWeightKg = "12500";
          next.unitPrice = "4200";
          next.handlingFee = "1000000";
          next.subtotal = "52500000";
          next.totalAmount = "53500000";
          next.description = "Thu mua cơm dừa tươi xe 71C-123.45 từ thương lái Ba Dừa Bến Tre";
        }
      }

      if (next.costCategory === "OVERHEAD" || next.costCategory === "PROCESSING") {
        if (next.docType === "PURCHASE_SLIP") {
          const amt = patch.totalAmount !== undefined ? patch.totalAmount : (patch.subtotal !== undefined ? patch.subtotal : next.totalAmount || "0");
          next.totalAmount = amt;
          next.subtotal = amt;
        } else {
          const sub = Number(next.subtotal) || 0;
          const rate = Number(next.vatRate) || 0;
          const vat = Math.round((sub * rate) / 100);
          next.vatAmount = String(vat);
          next.totalAmount = String(sub + vat);
        }
      } else {
        // RAW_MATERIAL
        if (next.docType === "PURCHASE_SLIP") {
          const net = Number(next.netWeightKg !== undefined ? next.netWeightKg : next.grossWeightKg) || 0;
          next.netWeightKg = String(net);
          next.grossWeightKg = String(net);

          const price = Number(next.unitPrice) || 0;
          const sub = net * price;
          next.subtotal = String(sub);

          const fee = Number(next.handlingFee) || 0;
          next.totalAmount = String(sub + fee);
        } else {
          const sub = Number(next.subtotal) || 0;
          const rate = Number(next.vatRate) || 0;
          const vat = Math.round((sub * rate) / 100);
          next.vatAmount = String(vat);
          next.totalAmount = String(sub + vat);
        }
      }

      return next;
    });
  }

  // Switch docType tab
  function handleSwitchDocType(type: DocType) {
    if (type === "PURCHASE_SLIP") {
      setForm({
        ...INITIAL_FORM,
        docType: "PURCHASE_SLIP",
        voucherNo: `PCN-${new Date().toISOString().slice(0, 7).replace("-", "")}-${String(invoices.length + 1).padStart(3, "0")}`
      });
    } else {
      setForm({
        ...INITIAL_FORM,
        docType: "VAT_INVOICE",
        voucherNo: "0012345",
        invoiceSeries: "1C24TAA",
        taxCode: "1300998877",
        supplierName: "Công ty Thiết Bị Công Nghiệp Miền Nam",
        supplierCode: "NCC-TB-MIENNAM",
        costCategory: "PROCESSING",
        processStage: "LOC",
        allocationMode: "PERIOD",
        grossWeightKg: "",
        tareWeightKg: "",
        netWeightKg: "",
        unitPrice: "",
        handlingFee: "",
        subtotal: "14200000",
        vatRate: "8",
        vatAmount: "1136000",
        totalAmount: "15336000",
        description: "Mua màng lọc dầu khung bản & phụ kiện máy lọc T11/2026",
        attachmentFileName: "HD_1C24TAA_0012345.pdf"
      });
    }
    setDuplicateWarning(null);
    setFeedback(null);
  }

  function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function handleAddFiles(fileList: FileList | File[] | null) {
    if (!fileList || fileList.length === 0) return;
    setFileUploadError(null);

    const allowedExts = [".pdf", ".xml", ".jpg", ".jpeg", ".png", ".webp"];
    const maxBytes = 10 * 1024 * 1024;
    const incoming = Array.from(fileList);
    const nextFiles = [...selectedFiles];

    for (const file of incoming) {
      const lower = file.name.toLowerCase();
      const hasValidExt = allowedExts.some((ext) => lower.endsWith(ext));
      if (!hasValidExt) {
        setFileUploadError(`Tệp "${file.name}" sai định dạng. Chỉ chấp nhận: .pdf, .xml, .jpg, .jpeg, .png, .webp`);
        return;
      }
      if (file.size > maxBytes) {
        setFileUploadError(`Tệp "${file.name}" vượt quá dung lượng tối đa 10MB.`);
        return;
      }
      if (nextFiles.length >= 3) {
        setFileUploadError("Chỉ được đính kèm tối đa 3 tệp cho mỗi chứng từ.");
        return;
      }
      if (!nextFiles.some((f) => f.name === file.name && f.size === file.size)) {
        nextFiles.push(file);
      }
    }

    setSelectedFiles(nextFiles);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleRemoveSelectedFile(index: number) {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== index));
    setFileUploadError(null);
  }

  function resetAttachments() {
    setSelectedFiles([]);
    setFileUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function openDetailDrawer(inv: PurchasingInvoiceItem) {
    setDetailInvoice(inv);
    setDrawerEditMode(false);
    setDrawerEditForm({
      supplierName: inv.supplierName || "",
      voucherDate: inv.voucherDate || "",
      costCategory: inv.costCategory || "RAW_MATERIAL",
      allocationMode: inv.allocationMode || "BATCH",
      netWeightKg: inv.netWeightKg ? String(inv.netWeightKg) : "",
      unitPrice: inv.unitPrice ? String(inv.unitPrice) : "",
      totalAmount: String(inv.totalAmount || 0),
      description: inv.description || ""
    });
  }

  async function handleDrawerUploadMore(fileList: FileList | null) {
    if (!detailInvoice || !fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const allowedExts = [".pdf", ".xml", ".jpg", ".jpeg", ".png", ".webp"];
    for (const f of files) {
      const lower = f.name.toLowerCase();
      if (!allowedExts.some((ext) => lower.endsWith(ext))) {
        alert(`Tệp "${f.name}" sai định dạng. Chỉ chấp nhận: .pdf, .xml, .jpg, .jpeg, .png, .webp`);
        return;
      }
      if (f.size > 10 * 1024 * 1024) {
        alert(`Tệp "${f.name}" vượt quá 10MB.`);
        return;
      }
    }

    try {
      setDrawerUploading(true);
      const fd = new FormData();
      for (const f of files) fd.append("files", f);
      const res = await fetch(`http://localhost:4000/api/purchasing/invoices/${detailInvoice.id}/attachments`, {
        method: "POST",
        body: fd
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Lỗi tải thêm tệp.");
      }
      const data = await res.json();
      const added = Array.isArray(data.attachments) ? data.attachments : [];
      const updatedInv = {
        ...detailInvoice,
        attachments: [...(detailInvoice.attachments || []), ...added]
      };
      setDetailInvoice(updatedInv);
      await loadInvoices();
    } catch (err: any) {
      alert(err.message || "Lỗi tải thêm tệp.");
    } finally {
      setDrawerUploading(false);
      if (drawerFileInputRef.current) drawerFileInputRef.current.value = "";
    }
  }

  async function handleSaveDrawerEdit() {
    if (!detailInvoice) return;
    try {
      setDrawerSaving(true);
      const res = await fetch(`http://localhost:4000/api/purchasing/invoices/${detailInvoice.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierName: drawerEditForm.supplierName,
          voucherDate: drawerEditForm.voucherDate,
          costCategory: drawerEditForm.costCategory,
          allocationMode: drawerEditForm.allocationMode,
          netWeightKg: drawerEditForm.netWeightKg ? Number(drawerEditForm.netWeightKg) : undefined,
          unitPrice: drawerEditForm.unitPrice ? Number(drawerEditForm.unitPrice) : undefined,
          totalAmount: Number(drawerEditForm.totalAmount) || 0,
          description: drawerEditForm.description
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Lỗi cập nhật chứng từ.");
      }
      setDrawerEditMode(false);
      await loadInvoices();
      setDetailInvoice((prev) =>
        prev
          ? {
              ...prev,
              supplierName: drawerEditForm.supplierName,
              voucherDate: drawerEditForm.voucherDate,
              costCategory: drawerEditForm.costCategory,
              allocationMode: drawerEditForm.allocationMode,
              netWeightKg: drawerEditForm.netWeightKg ? Number(drawerEditForm.netWeightKg) : prev.netWeightKg,
              unitPrice: drawerEditForm.unitPrice ? Number(drawerEditForm.unitPrice) : prev.unitPrice,
              totalAmount: Number(drawerEditForm.totalAmount) || prev.totalAmount,
              description: drawerEditForm.description
            }
          : null
      );
    } catch (err: any) {
      alert(err.message || "Lỗi cập nhật chứng từ.");
    } finally {
      setDrawerSaving(false);
    }
  }

  async function handleDeleteInvoice(inv: PurchasingInvoiceItem) {
    if (!confirm(`Bạn có chắc chắn muốn XÓA chứng từ ${inv.voucherNo} (${inv.supplierName})? Hành động này không thể hoàn tác.`)) {
      return;
    }
    try {
      const res = await fetch(`http://localhost:4000/api/purchasing/invoices/${inv.id}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Lỗi khi xóa chứng từ.");
      }
      setDetailInvoice(null);
      await loadInvoices();
    } catch (err: any) {
      alert(err.message || "Lỗi khi xóa chứng từ.");
    }
  }

  function handlePrintVoucher(inv: PurchasingInvoiceItem) {
    const isVat = inv.docType === "VAT_INVOICE" || inv.voucherNo?.startsWith("VAT");
    const isCashSlip = inv.voucherNo?.startsWith("PC-") || inv.costCategory === "OVERHEAD";
    const docTitle = isVat ? "HÓA ĐƠN GIÁ TRỊ GIA TĂNG (ĐẦU VÀO)" : isCashSlip ? "PHIẾU CHI NỘI BỘ" : "PHIẾU CÂN THU MUA CƠM DỪA";
    const formattedDate = inv.voucherDate ? new Date(inv.voucherDate).toLocaleDateString("vi-VN") : "—";
    const lineBase = inv.netWeightKg && inv.unitPrice
      ? Math.round(inv.netWeightKg * inv.unitPrice)
      : inv.subtotal;
    const handlingFeeRow = inv.handlingFee && inv.handlingFee > 0
      ? `<tr><td colspan="3">Phụ phí / Bốc xếp</td><td class="right nowrap">+${inv.handlingFee.toLocaleString("vi-VN")} đ</td></tr>`
      : "";
    const vatRow = inv.vatAmount && inv.vatAmount > 0
      ? `<tr><td colspan="3">Thuế GTGT (${inv.vatRate || 0}%)</td><td class="right nowrap">+${inv.vatAmount.toLocaleString("vi-VN")} đ</td></tr>`
      : "";

    const win = window.open("", "_blank", "width=820,height=700");
    if (!win) {
      alert("Trình duyệt đã chặn cửa sổ in. Vui lòng cho phép pop-up.");
      return;
    }
    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <title>In chứng từ - ${inv.voucherNo}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
        <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
        <style>
          @page { size: A5 landscape; margin: 10mm; }
          body { font-family: "Be Vietnam Pro", "Segoe UI", system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; padding: 14px; font-size: 12.5px; line-height: 1.45; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #064e3b; padding-bottom: 8px; margin-bottom: 12px; gap: 16px; }
          .company { font-weight: 700; font-size: 13.5px; color: #064e3b; }
          .title { text-align: center; font-size: 16px; font-weight: 800; margin: 8px 0 4px; }
          .sub { text-align: center; font-size: 12px; color: #475569; margin-bottom: 12px; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 16px; margin-bottom: 12px; font-size: 12px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 9px; text-align: left; font-variant-numeric: tabular-nums; }
          th { background: #f1f5f9; font-size: 11.5px; white-space: nowrap; }
          .right { text-align: right; }
          .nowrap { white-space: nowrap; }
          .total-row { background: #ecfdf5; font-weight: 800; color: #065f46; }
          .sigs { display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; margin-top: 20px; font-size: 12px; }
          .sigs div strong { display: block; margin-bottom: 40px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="company">XƯỞNG THU MUA &amp; ÉP DẦU DỪA BẾN TRE</div>
            <div>Cụm CN Long Định, Châu Thành, Bến Tre • MST: 0318999888</div>
          </div>
          <div style="text-align:right; white-space:nowrap;">
            <div><strong>Số CT:</strong> ${inv.voucherNo}</div>
            <div><strong>Ngày:</strong> ${formattedDate}</div>
          </div>
        </div>
        <div class="title">${docTitle}</div>
        <div class="sub">Trạng thái: ${inv.paymentStatus === "PAID" ? "Đã thanh toán" : "Chưa thanh toán"}</div>
        <div class="grid">
          <div><strong>Đối tác / Thương lái:</strong> ${inv.supplierName}</div>
          <div><strong>Biển số xe:</strong> ${inv.vehiclePlate || "—"}</div>
          <div><strong>Phân loại:</strong> ${inv.costCategory === "RAW_MATERIAL" ? "Nguyên liệu (Cơm dừa)" : inv.costCategory === "PROCESSING" ? "Chi phí vận hành" : "Chi phí phát sinh"}</div>
          <div><strong>Phân bổ:</strong> ${inv.allocationMode === "BATCH" ? "Theo mẻ ép" : "Theo tháng"} ${inv.batchCode ? "(" + inv.batchCode + ")" : ""}</div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Diễn giải</th>
              <th class="right nowrap" style="width:95px;">Khối lượng (kg)</th>
              <th class="right nowrap" style="width:90px;">Đơn giá</th>
              <th class="right nowrap" style="width:125px;">Thành tiền (VNĐ)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>${inv.description || inv.supplierName}</td>
              <td class="right nowrap">${inv.netWeightKg ? inv.netWeightKg.toLocaleString("vi-VN") : "—"}</td>
              <td class="right nowrap">${inv.unitPrice ? inv.unitPrice.toLocaleString("vi-VN") + " đ" : "—"}</td>
              <td class="right nowrap">${lineBase.toLocaleString("vi-VN")} đ</td>
            </tr>
            ${handlingFeeRow}
            ${vatRow}
          </tbody>
          <tfoot>
            <tr class="total-row">
              <td colspan="3">TỔNG TIỀN THANH TOÁN</td>
              <td class="right nowrap">${inv.totalAmount.toLocaleString("vi-VN")} đ</td>
            </tr>
          </tfoot>
        </table>
        <div class="sigs">
          <div><strong>Người lập phiếu</strong>(Ký, họ tên)</div>
          <div><strong>Thương lái / Người giao</strong>(Ký, họ tên)</div>
          <div><strong>Kế toán trưởng</strong>(Ký, họ tên)</div>
        </div>
        <script>
          window.onload = function() {
            if (document.fonts && document.fonts.ready) {
              document.fonts.ready.then(function() { window.print(); });
            } else {
              window.print();
            }
          };
        </script>
      </body>
      </html>
    `);
    win.document.close();
  }

  function openFilePreview(fileOrAtt: File | PurchasingAttachmentItem) {
    if (fileOrAtt instanceof File) {
      const url = URL.createObjectURL(fileOrAtt);
      setPreviewFile({ url, name: fileOrAtt.name, mimeType: fileOrAtt.type, isObjectUrl: true });
    } else {
      setPreviewFile({ url: fileOrAtt.fileUrl, name: fileOrAtt.originalName, mimeType: fileOrAtt.mimeType, isObjectUrl: false });
    }
  }

  function closeFilePreview() {
    if (previewFile?.isObjectUrl) {
      URL.revokeObjectURL(previewFile.url);
    }
    setPreviewFile(null);
  }

  function renderAttachmentUploadField(spanClass = "form-field span-12") {
    return (
      <div className={spanClass}>
        <label>Tệp PDF / XML / Ảnh đính kèm (tối đa 3 tệp, ≤ 10MB/tệp)</label>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFiles(true);
          }}
          onDragLeave={() => setIsDraggingFiles(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFiles(false);
            handleAddFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          style={{
            border: isDraggingFiles ? "2px dashed #059669" : "1.5px dashed #cbd5e1",
            borderRadius: "8px",
            padding: "12px 14px",
            background: isDraggingFiles ? "#ecfdf5" : "#f8fafc",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
            transition: "all 0.15s ease"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: "8px",
                background: "#dcfce7",
                color: "#059669",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              <AppIcon name="Upload" size={16} />
            </div>
            <div>
              <div style={{ fontSize: "13px", fontWeight: 600, color: "#0f172a" }}>
                Kéo thả tệp vào đây hoặc bấm Chọn tệp
              </div>
              <div style={{ fontSize: "11.5px", color: "#64748b" }}>
                Hỗ trợ: .pdf, .xml, .jpg, .jpeg, .png, .webp (Tối đa 3 tệp)
              </div>
            </div>
          </div>

          <button
            type="button"
            className="button"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            style={{
              padding: "6px 12px",
              fontSize: "12px",
              fontWeight: 600,
              background: "#ffffff",
              border: "1px solid #cbd5e1",
              color: "#0f172a"
            }}
          >
            Chọn tệp ({selectedFiles.length}/3)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.xml,.jpg,.jpeg,.png,.webp"
            onChange={(e) => handleAddFiles(e.target.files)}
            style={{ display: "none" }}
          />
        </div>

        {fileUploadError && (
          <div style={{ marginTop: "6px", fontSize: "12px", color: "#dc2626", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
            <AppIcon name="AlertTriangle" size={13} />
            {fileUploadError}
          </div>
        )}

        {selectedFiles.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "8px" }}>
            {selectedFiles.map((file, idx) => {
              const lower = file.name.toLowerCase();
              const canPreview = lower.endsWith(".pdf") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".png") || lower.endsWith(".webp");
              return (
                <div
                  key={`${file.name}-${file.size}-${idx}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "5px 10px",
                    borderRadius: "6px",
                    background: "#ffffff",
                    border: "1px solid #cbd5e1",
                    fontSize: "12px"
                  }}
                >
                  <AppIcon name="Paperclip" size={13} style={{ color: "#059669" }} />
                  <span style={{ fontWeight: 600, color: "#0f172a", maxWidth: "180px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {file.name}
                  </span>
                  <span style={{ fontSize: "11px", color: "#64748b" }}>
                    ({formatFileSize(file.size)})
                  </span>
                  {canPreview && (
                    <button
                      type="button"
                      onClick={() => openFilePreview(file)}
                      title="Xem trước tệp"
                      style={{
                        border: "none",
                        background: "#f1f5f9",
                        color: "#0369a1",
                        borderRadius: "4px",
                        padding: "2px 6px",
                        fontSize: "11px",
                        fontWeight: 600,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "3px"
                      }}
                    >
                      <AppIcon name="Eye" size={11} />
                      Xem
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveSelectedFile(idx)}
                    title="Xóa tệp"
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "#dc2626",
                      cursor: "pointer",
                      padding: "2px",
                      display: "inline-flex",
                      alignItems: "center"
                    }}
                  >
                    <AppIcon name="X" size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Submit invoice
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (duplicateWarning) {
      alert("Không thể lưu: " + duplicateWarning);
      return;
    }

    try {
      setIsSubmitting(true);
      setFeedback(null);

      const isRaw = form.costCategory === "RAW_MATERIAL";
      const isProcessing = form.costCategory === "PROCESSING";

      const payload = {
        docType: form.docType,
        voucherNo: form.voucherNo.trim(),
        voucherDate: form.voucherDate,
        supplierName: form.supplierName.trim(),
        supplierCode: form.supplierCode.trim() || undefined,
        traderType: isRaw ? traderMode : "VENDOR",
        supplierPhone: isRaw && traderMode === "WALK_IN" && walkInPhone.trim() ? walkInPhone.trim() : undefined,
        taxCode: form.taxCode.trim() || undefined,
        counterpartyAddress: form.counterpartyAddress.trim() || undefined,
        counterpartyIdNo: form.counterpartyIdNo.trim() || undefined,
        paymentMethodLabel: form.paymentMethodLabel || (form.docType === "VAT_INVOICE" ? "CK" : "TM"),
        taxAuthorityCode: form.taxAuthorityCode.trim() || undefined,
        vatRateLabel: form.docType === "VAT_INVOICE" ? (form.vatRateLabel || `${form.vatRate}%`) : "KCT",
        invoiceSeries: form.invoiceSeries.trim() || undefined,
        invoiceTemplate: form.invoiceTemplate.trim() || undefined,
        costCategory: form.costCategory,
        processStage: isProcessing ? form.processStage : undefined,
        allocationMode: form.costCategory === "OVERHEAD" ? "PERIOD" : form.allocationMode,
        batchId: isRaw ? (form.batchId.trim() || undefined) : undefined,
        vehiclePlate: isRaw ? (form.vehiclePlate.trim() || undefined) : undefined,
        grossWeightKg: isRaw ? (Number(form.grossWeightKg) || undefined) : undefined,
        tareWeightKg: isRaw ? (Number(form.tareWeightKg) || undefined) : undefined,
        netWeightKg: isRaw ? (Number(form.netWeightKg) || undefined) : undefined,
        unitPrice: isRaw ? (Number(form.unitPrice) || undefined) : undefined,
        handlingFee: isRaw ? (Number(form.handlingFee) || undefined) : undefined,
        subtotal: Number(form.subtotal) || Number(form.totalAmount) || 0,
        vatRate: form.docType === "VAT_INVOICE" ? (Number(form.vatRate) || undefined) : undefined,
        vatAmount: form.docType === "VAT_INVOICE" ? (Number(form.vatAmount) || undefined) : undefined,
        totalAmount: Number(form.totalAmount) || 0,
        description: form.description.trim() || undefined
      };

      let uploadedAttachments: PurchasingAttachmentItem[] = [];
      if (selectedFiles.length > 0) {
        const fd = new FormData();
        for (const f of selectedFiles) {
          fd.append("files", f);
        }
        fd.append("voucherNo", form.voucherNo.trim());
        fd.append("voucherDate", form.voucherDate);
        fd.append("docType", form.docType);
        fd.append("costCategory", form.costCategory);

        const uploadRes = await fetch("http://localhost:4000/api/purchasing/upload", {
          method: "POST",
          body: fd
        });
        if (!uploadRes.ok) {
          const errJson = await uploadRes.json().catch(() => ({}));
          throw new Error(errJson.message || "Lỗi khi tải tệp đính kèm lên máy chủ.");
        }
        const uploadData = await uploadRes.json();
        uploadedAttachments = Array.isArray(uploadData.files) ? uploadData.files : [];
      }

      await postApi("/purchasing/invoices", {
        ...payload,
        attachments: uploadedAttachments
      });
      resetAttachments();
      setFeedback({
        type: "success",
        message: `Đã lưu thành công ${form.docType === "PURCHASE_SLIP" ? "phiếu cân" : "hóa đơn"} số ${form.voucherNo} vào CSDL nội bộ!`
      });

      // Reload list
      await loadInvoices();
      await loadSuppliersList();

      // Reset voucherNo for next entry
      if (form.docType === "PURCHASE_SLIP") {
        setForm((prev) => ({
          ...prev,
          voucherNo: `PCN-${new Date().toISOString().slice(0, 7).replace("-", "")}-${String(invoices.length + 2).padStart(3, "0")}`
        }));
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err.message || "Lỗi khi lưu chứng từ."
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  // 1-Click Payment
  async function handleCreatePayment(invoice: PurchasingInvoiceItem, channel: "cash" | "bank") {
    const channelName = channel === "cash" ? "Tiền mặt (Phiếu chi PC)" : "Chuyển khoản (Báo nợ BN)";
    const confirmed = confirm(
      `Xác nhận thanh toán ${currency.format(invoice.totalAmount)} cho ${invoice.supplierName} qua ${channelName}?\nHệ thống sẽ tự động tạo chứng từ thanh toán trong mục Thu chi & Thanh toán.`
    );
    if (!confirmed) return;

    try {
      await postApi(`/purchasing/invoices/${invoice.id}/create-payment`, {
        paymentChannel: channel,
        cashBookCode: "QUY-XUONG",
        bankAccountCode: "VCB-001"
      });

      alert(`Thanh toán thành công! Đã tạo chứng từ thu chi và cập nhật trạng thái hóa đơn ${invoice.voucherNo}.`);
      await loadInvoices();
    } catch (err: any) {
      alert("Lỗi khi lập chứng từ thanh toán: " + err.message);
    }
  }

  // Filter by period first
  const periodInvoices = filterByPeriod(invoices, (item) => item.voucherDate, period);

  // Compute metrics based on selected period
  const totalAmount = periodInvoices.reduce((sum, item) => sum + item.totalAmount, 0);
  const totalRawWeightTons = periodInvoices
    .filter((item) => item.costCategory === "RAW_MATERIAL")
    .reduce((sum, item) => sum + (item.netWeightKg || 0), 0) / 1000;
  const unpaidAmount = periodInvoices
    .filter((item) => item.paymentStatus === "UNPAID")
    .reduce((sum, item) => sum + item.totalAmount, 0);
  const paidAmount = periodInvoices
    .filter((item) => item.paymentStatus === "PAID")
    .reduce((sum, item) => sum + item.totalAmount, 0);

  // Filter invoices
  const filteredInvoices = periodInvoices.filter((item) => {
    if (filterDocType !== "ALL" && item.docType !== filterDocType) return false;
    if (filterCostCategory !== "ALL" && item.costCategory !== filterCostCategory) return false;
    if (filterPaymentStatus !== "ALL" && item.paymentStatus !== filterPaymentStatus) return false;
    if (filterQuery.trim()) {
      const q = filterQuery.toLowerCase();
      const matchNo = item.voucherNo.toLowerCase().includes(q);
      const matchSup = item.supplierName.toLowerCase().includes(q);
      const matchDesc = item.description?.toLowerCase().includes(q);
      const matchTax = item.taxCode?.toLowerCase().includes(q);
      if (!matchNo && !matchSup && !matchDesc && !matchTax) return false;
    }
    return true;
  });

  // Paged invoices
  const pagedInvoices = filteredInvoices.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <AppShell activeModule="purchasing">
      <div className="workspace">
        {/* Breadcrumb & Period Filter */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div className="breadcrumb" style={{ margin: 0 }}>
            <span>Trang chủ</span>
            <span>/</span>
            <span>Hóa đơn Vào &amp; Thu mua</span>
          </div>

          <PeriodFilter
            value={period}
            onChange={(val) => {
              setPeriod(val);
              setCurrentPage(1);
            }}
          />
        </div>

        {/* Hero Section */}
        <section className="hero-panel">
          <div>
            <div className="eyebrow">XƯỞNG ÉP DẦU DỪA</div>
            <h2 className="hero-title" style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0 }}>
              <span>Hóa đơn Đầu vào &amp; Thu mua cơm dừa</span>
              <HelpTooltip
                align="left"
                size={18}
                title="Nghiệp vụ Đầu vào & Thu mua"
                text="Nhập nhanh phiếu cân thu mua cơm dừa từ thương lái (không VAT — bảng kê 01/TNDN) và hóa đơn chi phí có VAT (điện, màng lọc, bảo trì, bao bì). Hệ thống tự động phân loại chi phí, chống nhập trùng và liên kết công nợ TK 331."
              />
            </h2>
          </div>
          <div className="sync-panel" style={{ background: "#134e4a" }}>
            <strong style={{ color: "#34d399" }}>{filteredInvoices.length} chứng từ</strong>
            <span>
              Đã ghi nhận {totalRawWeightTons.toFixed(1)} tấn cơm dừa nguyên liệu trong kỳ ({period}).
            </span>
          </div>
        </section>

        {/* KPI Grid */}
        <div className="kpi-grid">
          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Tổng chi phí &amp; Thu mua
              <HelpTooltip
                align="left"
                text="Tổng giá trị toàn bộ phiếu cân thu mua cơm dừa và hóa đơn chi phí đầu vào phát sinh trong kỳ báo cáo đang chọn."
              />
            </div>
            <div className="kpi-value" style={{ color: "#15936b" }}>{currency.format(totalAmount)}</div>
          </article>
          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Cơm dừa nhập xưởng
              <HelpTooltip
                text="Tổng khối lượng cơm dừa nguyên liệu đã cân nhập kho trong kỳ để cấp cho các mẻ ép/lọc dầu dừa thô."
              />
            </div>
            <div className="kpi-value" style={{ color: "#0f7bbf" }}>{totalRawWeightTons.toFixed(2)} Tấn</div>
          </article>
          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Công nợ chưa trả
              <HelpTooltip
                text="Tổng số tiền phải trả (TK 331) còn nợ thương lái và nhà cung cấp dịch vụ chưa phát sinh chứng từ thanh toán."
              />
            </div>
            <div className="kpi-value" style={{ color: "#dc2626" }}>{currency.format(unpaidAmount)}</div>
          </article>
          <article className="kpi-card">
            <div className="kpi-label" style={{ display: "flex", alignItems: "center" }}>
              Đã thanh toán
              <HelpTooltip
                align="right"
                text="Tổng giá trị các chứng từ đầu vào đã được tất toán qua Phiếu chi tiền mặt (PC) hoặc Báo nợ/UNC Ngân hàng (BN)."
              />
            </div>
            <div className="kpi-value" style={{ color: "#16a34a" }}>{currency.format(paidAmount)}</div>
          </article>
        </div>

        {/* Smart Entry Form */}
        <section className="panel" style={{ marginTop: "24px" }}>
          <div className="subsection" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <AppIcon
                  name={form.costCategory === "OVERHEAD" ? "ReceiptText" : form.costCategory === "PROCESSING" ? "Factory" : "Scale"}
                  size={18}
                  style={{ color: "var(--brand)" }}
                />
                {form.costCategory === "OVERHEAD"
                  ? "Chi phí phát sinh (Tiếp khách, việc đột xuất...)"
                  : form.costCategory === "PROCESSING"
                  ? "Chi phí vận hành xưởng (Nhân công, CSVC, điện nước)"
                  : form.docType === "PURCHASE_SLIP"
                  ? "Phiếu cân thu mua cơm dừa (Thương lái)"
                  : "Hóa đơn Chi phí có VAT"}
                <HelpTooltip
                  align="left"
                  text={
                    form.costCategory === "OVERHEAD"
                      ? "Theo dõi nhanh chi phí phát sinh đột xuất: chỉ cần ghi rõ đối tượng, nội dung và ngày phát sinh."
                      : form.costCategory === "PROCESSING"
                      ? "Chi phí vận hành sản xuất: nhân công máy ép & lọc, cơ sở vật chất xưởng, điện nước."
                      : form.docType === "PURCHASE_SLIP"
                      ? "Bảng kê cân hàng theo chuyến xe từ thương lái (mẫu 01/TNDN), không chịu thuế VAT."
                      : "Hóa đơn điện tử GTGT có thuế suất, MST và tệp PDF/XML đính kèm; cần thanh toán qua ngân hàng (BN) để khấu trừ thuế."
                  }
                />
              </h3>
            </div>

            {/* Doc Type Selector */}
            <div style={{ display: "flex", gap: "8px", background: "#f1f5f9", padding: "4px", borderRadius: "8px" }}>
              <button
                type="button"
                onClick={() => handleSwitchDocType("PURCHASE_SLIP")}
                className={`button ${form.docType === "PURCHASE_SLIP" ? "primary" : ""}`}
                style={{ fontSize: "13px", padding: "6px 14px", height: "auto", display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <AppIcon name="Scale" size={15} />
                Phiếu cân cơm dừa / Chi nội bộ
              </button>
              <button
                type="button"
                onClick={() => handleSwitchDocType("VAT_INVOICE")}
                className={`button ${form.docType === "VAT_INVOICE" ? "primary" : ""}`}
                style={{ fontSize: "13px", padding: "6px 14px", height: "auto", display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <AppIcon name="ReceiptText" size={15} />
                Hóa đơn VAT chi phí
              </button>
            </div>
          </div>

          {/* Feedback & Warnings */}
          {feedback && (
            <div
              style={{
                padding: "12px 16px",
                borderRadius: "8px",
                marginBottom: "16px",
                fontSize: "14px",
                fontWeight: 600,
                background: feedback.type === "success" ? "#ecfdf5" : "#fef2f2",
                color: feedback.type === "success" ? "#065f46" : "#991b1b",
                border: `1px solid ${feedback.type === "success" ? "#a7f3d0" : "#fecaca"}`,
                display: "flex",
                alignItems: "center",
                gap: 8
              }}
            >
              <AppIcon name={feedback.type === "success" ? "CheckCircle2" : "AlertCircle"} size={16} />
              <span>{feedback.message}</span>
            </div>
          )}

          {duplicateWarning && (
            <div
              style={{
                padding: "12px 16px",
                borderRadius: "8px",
                marginBottom: "16px",
                fontSize: "14px",
                fontWeight: 700,
                background: "#fff1f2",
                color: "#be123c",
                border: "2px solid #f43f5e",
                display: "flex",
                alignItems: "center",
                gap: "10px"
              }}
            >
              <AppIcon name="AlertTriangle" size={20} style={{ color: "#e11d48" }} />
              <div>{duplicateWarning}</div>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              {/* Row 1: Document details */}
              <div className="form-field span-3">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 2 }}>
                  <label style={{ margin: 0 }}>
                    {form.costCategory === "OVERHEAD"
                      ? "Số phiếu chi / Số CT *"
                      : form.docType === "PURCHASE_SLIP"
                      ? "Số phiếu cân *"
                      : "Số hóa đơn GTGT *"}
                  </label>
                  {!duplicateWarning && form.voucherNo && !isCheckingDuplicate && (
                    <span
                      style={{
                        fontSize: "11px",
                        color: "#16a34a",
                        fontWeight: 700,
                        background: "#dcfce7",
                        padding: "1px 6px",
                        borderRadius: "4px",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 2
                      }}
                    >
                      <AppIcon name="Check" size={11} />
                      Hợp lệ
                    </span>
                  )}
                </div>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <input
                    type="text"
                    required
                    value={form.voucherNo}
                    onChange={(e) => handleFormChange({ voucherNo: e.target.value })}
                    placeholder={
                      form.costCategory === "OVERHEAD"
                        ? "PC-202611-001"
                        : form.docType === "PURCHASE_SLIP"
                        ? "PCN-202611-001"
                        : "0012345"
                    }
                    style={{
                      width: "100%",
                      borderColor: duplicateWarning ? "#f43f5e" : undefined,
                      background: duplicateWarning ? "#fff5f5" : undefined
                    }}
                  />
                  {isCheckingDuplicate && (
                    <span
                      style={{
                        position: "absolute",
                        right: "8px",
                        fontSize: "11px",
                        color: "var(--muted)",
                        pointerEvents: "none"
                      }}
                    >
                      ...
                    </span>
                  )}
                </div>
              </div>

              {form.docType === "VAT_INVOICE" && (
                <>
                  <div className="form-field span-3">
                    <label>Ký hiệu hóa đơn</label>
                    <input
                      type="text"
                      value={form.invoiceSeries}
                      onChange={(e) => handleFormChange({ invoiceSeries: e.target.value })}
                      placeholder="1C24TAA"
                    />
                  </div>
                  <div className="form-field span-3">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <label style={{ margin: 0 }}>Mã số thuế (MST) NCC</label>
                      <span style={{ fontSize: 10, color: "var(--brand)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <AppIcon name="Zap" size={11} />
                        Auto-fill
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 4, marginTop: 4 }}>
                      <input
                        type="text"
                        value={form.taxCode}
                        onChange={(e) => {
                          const val = e.target.value;
                          handleFormChange({ taxCode: val });
                          setTaxLookupError(null);
                          setTaxLookupSuccess(null);
                          const clean = val.trim().replace(/[^0-9-]/g, "");
                          if (clean.length === 10 || clean.length === 13 || clean.length === 14) {
                            handleLookupSupplierTaxCode(clean);
                          }
                        }}
                        placeholder="1300123456"
                        style={{ flex: 1 }}
                      />
                      <button
                        type="button"
                        onClick={() => handleLookupSupplierTaxCode()}
                        disabled={taxLookupLoading || !form.taxCode?.trim()}
                        style={{
                          padding: "0 8px",
                          background: taxLookupLoading ? "#94a3b8" : "var(--brand)",
                          color: "#fff",
                          border: "none",
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: taxLookupLoading ? "not-allowed" : "pointer"
                        }}
                        title="Tra cứu MST nhà cung cấp"
                      >
                        {taxLookupLoading ? "..." : "Tra cứu"}
                      </button>
                    </div>
                    {taxLookupError && (
                      <div style={{ fontSize: 10, color: "#dc2626", marginTop: 2, display: "flex", alignItems: "center", gap: 4 }}>
                        <AppIcon name="AlertTriangle" size={11} />
                        <span>{taxLookupError}</span>
                      </div>
                    )}
                    {taxLookupSuccess && (
                      <div style={{ fontSize: 10, color: "#059669", marginTop: 2, fontWeight: 500, display: "flex", alignItems: "center", gap: 4 }}>
                        <AppIcon name="CheckCircle2" size={11} />
                        <span>{taxLookupSuccess}</span>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="form-field span-3">
                <label>
                  {form.costCategory === "OVERHEAD" ? "Ngày chi / Ngày chứng từ *" : "Ngày lập / Ngày cân *"}
                </label>
                <input
                  type="date"
                  required
                  value={form.voucherDate}
                  onChange={(e) => handleFormChange({ voucherDate: e.target.value })}
                />
              </div>

              <div className="form-field span-6">
                {form.costCategory === "RAW_MATERIAL" && form.docType === "PURCHASE_SLIP" ? (
                  <>
                    <label>Thương lái cấp cơm dừa *</label>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <input
                        type="text"
                        required
                        list="traders-datalist"
                        value={form.supplierName}
                        onChange={(e) => {
                          const val = e.target.value;
                          const matched = suppliersList.find((s) => s.name === val);
                          handleFormChange({
                            supplierName: val,
                            supplierCode: matched?.code || "",
                            vehiclePlate: matched?.vehiclePlate || form.vehiclePlate
                          });
                        }}
                        placeholder="Chọn hoặc nhập tên thương lái..."
                        style={{ flex: 1 }}
                      />
                      <datalist id="traders-datalist">
                        {suppliersList
                          .filter((s) => s.traderType !== "VENDOR")
                          .map((s) => (
                            <option key={s.id} value={s.name} />
                          ))}
                      </datalist>
                      {(() => {
                        const activeSup = suppliersList.find((s) => s.name === form.supplierName);
                        const phone = normalizeZaloPhone(activeSup?.phone);
                        if (!phone) return null;
                        return (
                          <div style={{ display: "inline-flex", gap: 4, flexShrink: 0 }}>
                            {isMobileDevice ? (
                              <a
                                href={`tel:${phone}`}
                                title={`Gọi SIM ${activeSup?.phone}`}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  height: 38,
                                  padding: "0 10px",
                                  borderRadius: 6,
                                  background: "#059669",
                                  color: "#ffffff",
                                  fontSize: 12,
                                  fontWeight: 700,
                                  textDecoration: "none",
                                  whiteSpace: "nowrap"
                                }}
                              >
                                <AppIcon name="PhoneCall" size={13} />
                                SIM
                              </a>
                            ) : (
                              <button
                                type="button"
                                disabled
                                title="Gọi SIM chỉ khả dụng trên trình duyệt điện thoại"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  height: 38,
                                  padding: "0 10px",
                                  borderRadius: 6,
                                  background: "#f1f5f9",
                                  color: "#94a3b8",
                                  border: "1px solid #e2e8f0",
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: "not-allowed",
                                  whiteSpace: "nowrap"
                                }}
                              >
                                <AppIcon name="PhoneCall" size={13} />
                                SIM
                              </button>
                            )}
                            <a
                              href={`https://zalo.me/${phone}`}
                              target="_blank"
                              rel="noreferrer"
                              title={`Gọi Zalo ${activeSup?.phone}`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                height: 38,
                                padding: "0 10px",
                                borderRadius: 6,
                                background: "#0068FF",
                                color: "#ffffff",
                                fontSize: 12,
                                fontWeight: 700,
                                textDecoration: "none",
                                whiteSpace: "nowrap"
                              }}
                            >
                              <AppIcon name="MessageCircle" size={13} />
                              Zalo
                            </a>
                          </div>
                        );
                      })()}
                    </div>
                  </>
                ) : (
                  <>
                    <label>
                      {form.costCategory === "OVERHEAD"
                        ? "Chi cho ai / Người nhận tiền / Đơn vị *"
                        : form.costCategory === "PROCESSING"
                        ? "Đơn vị cung ứng / Nhân sự vận hành *"
                        : form.docType === "PURCHASE_SLIP"
                        ? "Tên Thương lái *"
                        : "Tên Nhà cung cấp *"}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.supplierName}
                      onChange={(e) => handleFormChange({ supplierName: e.target.value })}
                      placeholder={
                        form.costCategory === "OVERHEAD"
                          ? "VD: Nhà hàng Sông Quê (Tiếp thương lái), Anh Bảy thợ điện..."
                          : form.docType === "PURCHASE_SLIP"
                          ? "Thương lái Ba Dừa / Cty Điện Lực..."
                          : "Công ty Thiết Bị Công Nghiệp Miền Nam..."
                      }
                    />
                  </>
                )}
              </div>

              {/* Row 2: Categorization */}
              <div className={form.costCategory === "OVERHEAD" ? "form-field span-4" : form.costCategory === "PROCESSING" ? "form-field span-4" : "form-field span-3"}>
                <label>Nhóm chi phí *</label>
                <select
                  value={form.costCategory}
                  onChange={(e) => handleFormChange({ costCategory: e.target.value as CostCategory })}
                >
                  <option value="RAW_MATERIAL">Nguyên liệu trực tiếp (Cơm dừa)</option>
                  <option value="PROCESSING">Chi phí vận hành (nhân công, cơ sở vật chất, điện nước)</option>
                  <option value="OVERHEAD">Chi phí phát sinh (tiếp khách, đột xuất...)</option>
                </select>
              </div>

              {/* SPECIFIC FIELDS FOR CHI PHÍ PHÁT SINH */}
              {form.costCategory === "OVERHEAD" && (
                <>
                  <div className="form-field span-8">
                    <label style={{ color: "#b45309", fontWeight: 700 }}>
                      Nội dung chi / Lý do phát sinh *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.description}
                      onChange={(e) => handleFormChange({ description: e.target.value })}
                      placeholder="VD: Cơm trưa tiếp đoàn thương lái Bến Tre, chi phí xăng xe đột xuất..."
                    />
                  </div>

                  <div className="form-field span-6">
                    <label style={{ color: "#065f46", fontWeight: 800 }}>
                      SỐ TIỀN CHI PHÁT SINH (VNĐ) *
                    </label>
                    <input
                      type="number"
                      required
                      min="1000"
                      value={form.totalAmount}
                      onChange={(e) => handleFormChange({ totalAmount: e.target.value, subtotal: e.target.value })}
                      placeholder="1500000"
                      style={{ background: "#ecfdf5", color: "#065f46", fontWeight: 800, fontSize: "16px" }}
                    />
                  </div>

                  {renderAttachmentUploadField("form-field span-6")}
                </>
              )}

              {/* SPECIFIC FIELDS FOR CHI PHÍ VẬN HÀNH */}
              {form.costCategory === "PROCESSING" && (
                <>
                  <div className="form-field span-4">
                    <label>Hạng mục vận hành xưởng *</label>
                    <select
                      value={form.processStage}
                      onChange={(e) => handleFormChange({ processStage: e.target.value as ProcessStage })}
                    >
                      <option value="EP">1. Nhân công vận hành máy ép &amp; lọc</option>
                      <option value="LOC">2. Chi phí Điện nước &amp; năng lượng sản xuất</option>
                      <option value="DONG_PHUY">3. Cơ sở vật chất, nhà xưởng &amp; bảo trì</option>
                    </select>
                  </div>

                  <div className="form-field span-4">
                    <label>Chế độ phân bổ *</label>
                    <select
                      value={form.allocationMode}
                      onChange={(e) => handleFormChange({ allocationMode: e.target.value as AllocationMode })}
                    >
                      <option value="PERIOD">Kỳ/Tháng (Phân bổ theo sản lượng dầu)</option>
                      <option value="BATCH">Mẻ/Lô ép (Gắn trực tiếp mẻ)</option>
                    </select>
                  </div>

                  {form.docType === "PURCHASE_SLIP" ? (
                    <>
                      <div className="form-field span-6">
                        <label style={{ color: "#0f766e", fontWeight: 800 }}>
                          SỐ TIỀN CHI PHÍ VẬN HÀNH (VNĐ) *
                        </label>
                        <input
                          type="number"
                          required
                          min="1000"
                          value={form.totalAmount}
                          onChange={(e) => handleFormChange({ totalAmount: e.target.value, subtotal: e.target.value })}
                          placeholder="18500000"
                          style={{ background: "#f0fdf4", color: "#0f766e", fontWeight: 800, fontSize: "16px" }}
                        />
                      </div>

                      <div className="form-field span-6">
                        <label>Nội dung chi tiết / Diễn giải</label>
                        <input
                          type="text"
                          value={form.description}
                          onChange={(e) => handleFormChange({ description: e.target.value })}
                          placeholder="VD: Tiền điện 3 pha máy ép lọc tháng 11/2026..."
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="form-field span-4">
                        <label>Tiền trước thuế (VNĐ) *</label>
                        <input
                          type="number"
                          required
                          value={form.subtotal}
                          onChange={(e) => handleFormChange({ subtotal: e.target.value })}
                          placeholder="10000000"
                        />
                      </div>

                      <div className="form-field span-4">
                        <label>Thuế suất VAT (%)</label>
                        <select
                          value={form.vatRate}
                          onChange={(e) => handleFormChange({ vatRate: e.target.value })}
                        >
                          <option value="0">0%</option>
                          <option value="5">5%</option>
                          <option value="8">8% (Giảm thuế)</option>
                          <option value="10">10%</option>
                        </select>
                      </div>

                      <div className="form-field span-4">
                        <label>Tiền thuế GTGT (VNĐ)</label>
                        <input
                          type="text"
                          readOnly
                          value={Number(form.vatAmount).toLocaleString("vi-VN")}
                          style={{ background: "#f8fafc" }}
                        />
                      </div>

                      <div className="form-field span-6">
                        <label>TỔNG TIỀN THANH TOÁN (VNĐ) *</label>
                        <input
                          type="text"
                          readOnly
                          value={currency.format(Number(form.totalAmount) || 0)}
                          style={{ background: "#ecfdf5", color: "#065f46", fontWeight: 800, fontSize: "16px" }}
                        />
                      </div>

                      <div className="form-field span-6">
                        <label>Nội dung chi tiết / Diễn giải</label>
                        <input
                          type="text"
                          value={form.description}
                          onChange={(e) => handleFormChange({ description: e.target.value })}
                          placeholder="VD: Mua màng lọc khung bản và phụ tùng thay thế..."
                        />
                      </div>
                    </>
                  )}

                  {renderAttachmentUploadField("form-field span-12")}
                </>
              )}

              {/* SPECIFIC FIELDS FOR NGUYÊN LIỆU TRỰC TIẾP (CƠM DỪA) */}
              {form.costCategory === "RAW_MATERIAL" && (
                <>
                  <div className="form-field span-3">
                    <label>Chế độ phân bổ *</label>
                    <select
                      value={form.allocationMode}
                      onChange={(e) => handleFormChange({ allocationMode: e.target.value as AllocationMode })}
                    >
                      <option value="BATCH">Mẻ/Lô ép (Gắn trực tiếp mẻ)</option>
                      <option value="PERIOD">Kỳ/Tháng (Phân bổ theo sản lượng dầu)</option>
                    </select>
                  </div>

                  <div className="form-field span-3">
                    <label>Biển số xe cân</label>
                    <input
                      type="text"
                      value={form.vehiclePlate}
                      onChange={(e) => handleFormChange({ vehiclePlate: e.target.value })}
                      placeholder="71C-123.45"
                    />
                  </div>

                  <div className="form-field span-3">
                    <label>Khối lượng cơm dừa (kg) *</label>
                    <input
                      type="number"
                      required
                      value={form.netWeightKg}
                      onChange={(e) => handleFormChange({ netWeightKg: e.target.value, grossWeightKg: e.target.value })}
                      placeholder="12500"
                      style={{ fontWeight: 700, color: "#0f766e" }}
                    />
                  </div>

                  <div className="form-field span-3">
                    <label>Đơn giá cơm dừa (đ/kg) *</label>
                    <input
                      type="number"
                      required
                      value={form.unitPrice}
                      onChange={(e) => handleFormChange({ unitPrice: e.target.value })}
                      placeholder="4200"
                    />
                  </div>

                  <div className="form-field span-3">
                    <label>Tiền bốc xếp / phụ phí (VNĐ)</label>
                    <input
                      type="number"
                      value={form.handlingFee}
                      onChange={(e) => handleFormChange({ handlingFee: e.target.value })}
                      placeholder="1000000"
                    />
                  </div>

                  <div className="form-field span-3">
                    <label style={{ display: "flex", alignItems: "center" }}>
                      {form.docType === "PURCHASE_SLIP" ? "Số CCCD/CMND người bán" : "Mã CQT (nếu có)"}
                      <HelpTooltip
                        text={
                          form.docType === "PURCHASE_SLIP"
                            ? "Bắt buộc theo Bảng kê thu mua nông sản Mẫu 01/TNDN (TT 78/2014 & TT 96/2015) để được tính chi phí được trừ TNDN."
                            : "Mã của Cơ quan thuế cấp trên Hóa đơn điện tử có mã (ký hiệu bắt đầu bằng chữ C)."
                        }
                      />
                    </label>
                    {form.docType === "PURCHASE_SLIP" ? (
                      <input
                        type="text"
                        value={form.counterpartyIdNo}
                        onChange={(e) => handleFormChange({ counterpartyIdNo: e.target.value })}
                        placeholder="12 số CCCD thương lái"
                      />
                    ) : (
                      <input
                        type="text"
                        value={form.taxAuthorityCode}
                        onChange={(e) => handleFormChange({ taxAuthorityCode: e.target.value })}
                        placeholder="00E26..."
                      />
                    )}
                  </div>

                  <div className="form-field span-6">
                    <label>{form.docType === "PURCHASE_SLIP" ? "Địa chỉ người bán (Mẫu 01/TNDN)" : "Địa chỉ Nhà cung cấp"}</label>
                    <input
                      type="text"
                      value={form.counterpartyAddress}
                      onChange={(e) => handleFormChange({ counterpartyAddress: e.target.value })}
                      placeholder="Ấp/Xã/Huyện/Tỉnh của người bán..."
                    />
                  </div>

                  <div className="form-field span-3">
                    <label>Hình thức TT *</label>
                    <select
                      value={form.paymentMethodLabel}
                      onChange={(e) => handleFormChange({ paymentMethodLabel: e.target.value })}
                    >
                      <option value="TM">TM (Tiền mặt)</option>
                      <option value="CK">CK (Chuyển khoản)</option>
                      <option value="TM/CK">TM/CK</option>
                    </select>
                  </div>

                  <div className="form-field span-6">
                    <label>
                      TỔNG TIỀN THANH TOÁN (VNĐ) * — <span style={{ fontWeight: 500, fontStyle: "italic", fontSize: 12, color: "#047857" }}>{numberToVietnameseWords(Number(form.totalAmount) || 0)}</span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={currency.format(Number(form.totalAmount) || 0)}
                      style={{ background: "#ecfdf5", color: "#065f46", fontWeight: 800, fontSize: "16px" }}
                    />
                  </div>

                  {form.docType === "VAT_INVOICE" && Number(form.totalAmount) >= 5000000 && (
                    <div
                      className="form-field span-12"
                      style={{
                        gridColumn: "1 / -1",
                        background: "#fffbeb",
                        border: "1px solid #fde68a",
                        color: "#92400e",
                        borderRadius: 8,
                        padding: "8px 12px",
                        fontSize: 12.5,
                        display: "flex",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8
                      }}
                    >
                      <AppIcon name="AlertTriangle" size={16} />
                      <span>
                        <strong>Quy định Điều 26 NĐ 181/2025/NĐ-CP (hiệu lực 01/07/2025):</strong> Hóa đơn GTGT đầu vào từ <strong>5.000.000 đ</strong> trở lên bắt buộc thanh toán <strong>không dùng tiền mặt (BN/UNC)</strong> để được khấu trừ thuế GTGT &amp; tính chi phí được trừ.
                      </span>
                    </div>
                  )}

                  <div className="form-field span-8">
                    <label>Nội dung chi tiết / Ghi chú</label>
                    <input
                      type="text"
                      value={form.description}
                      onChange={(e) => handleFormChange({ description: e.target.value })}
                      placeholder="Ghi chú về lô hàng, chất lượng cơm dừa..."
                    />
                  </div>

                  {renderAttachmentUploadField("form-field span-12")}
                </>
              )}
            </div>

            {/* Actions */}
            <div style={{ marginTop: "16px", display: "flex", justifyContent: "flex-end", gap: "12px" }}>
              <button
                type="button"
                className="button"
                onClick={() => { setForm(INITIAL_FORM); setTraderMode("REGULAR"); setWalkInPhone(""); resetAttachments(); }}
              >
                Làm mới form
              </button>
              <button
                type="submit"
                className="button primary"
                disabled={isSubmitting || !!duplicateWarning}
                style={{ opacity: duplicateWarning ? 0.5 : 1 }}
              >
                <AppIcon name="Save" />
                {isSubmitting ? "Đang lưu..." : "Lưu vào hệ thống"}
              </button>
            </div>
          </form>
        </section>

        {/* Invoices List Table */}
        <section className="panel" style={{ marginTop: "24px", padding: 0, overflow: "hidden" }}>
          <div className="subsection" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", padding: "16px 20px" }}>
            <div>
              <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>
                Danh sách Hóa đơn &amp; Bảng kê thu mua ({filteredInvoices.length})
              </h3>
              <span className="module-meta">
                Dữ liệu thời gian thực từ CSDL nội bộ • Trang {currentPage} / {Math.max(1, Math.ceil(filteredInvoices.length / pageSize))}
              </span>
            </div>

            {/* Filter controls */}
            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "nowrap" }}>
              <input
                type="text"
                placeholder="Tìm số HĐ, thương lái..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                style={{ width: "190px", padding: "6px 10px", fontSize: "13px" }}
              />

              <select
                value={filterDocType}
                onChange={(e) => setFilterDocType(e.target.value)}
                style={{ width: "135px", padding: "6px 8px", fontSize: "13px", borderRadius: "6px", border: "1px solid var(--line)" }}
              >
                <option value="ALL">Tất cả chứng từ</option>
                <option value="PURCHASE_SLIP">Phiếu cân</option>
                <option value="VAT_INVOICE">Hóa đơn VAT</option>
              </select>

              <select
                value={filterCostCategory}
                onChange={(e) => setFilterCostCategory(e.target.value)}
                style={{ width: "135px", padding: "6px 8px", fontSize: "13px", borderRadius: "6px", border: "1px solid var(--line)" }}
              >
                <option value="ALL">Tất cả chi phí</option>
                <option value="RAW_MATERIAL">Nguyên liệu (Cơm dừa)</option>
                <option value="PROCESSING">Vận hành (Xưởng)</option>
                <option value="OVERHEAD">Chi phí phát sinh</option>
              </select>

              <select
                value={filterPaymentStatus}
                onChange={(e) => setFilterPaymentStatus(e.target.value)}
                style={{ width: "130px", padding: "6px 8px", fontSize: "13px", borderRadius: "6px", border: "1px solid var(--line)" }}
              >
                <option value="ALL">Mọi trạng thái TT</option>
                <option value="UNPAID">Chưa thanh toán</option>
                <option value="PAID">Đã thanh toán</option>
              </select>

              <button
                type="button"
                className="button"
                onClick={loadInvoices}
                title="Tải lại danh sách"
                style={{ padding: "6px 10px", display: "inline-flex", alignItems: "center", justifyContent: "center", height: "34px", flexShrink: 0 }}
              >
                <AppIcon name="RefreshCw" size={13} />
              </button>
            </div>
          </div>

          <div style={{ overflowX: "auto", width: "100%" }}>
            <table className="data-table">
              <thead style={{ background: "#edf5f2", borderBottom: "1px solid #d1fae5" }}>
                <tr>
                  <th style={{ width: "160px", whiteSpace: "nowrap" }}>Chứng từ</th>
                  <th style={{ minWidth: "220px" }}>Đối tác / Diễn giải</th>
                  <th style={{ width: "160px", whiteSpace: "nowrap" }}>Phân loại</th>
                  <th style={{ width: "140px", textAlign: "right", whiteSpace: "nowrap" }}>Khối lượng &amp; Đơn giá</th>
                  <th style={{ width: "135px", textAlign: "right", whiteSpace: "nowrap" }}>Tổng tiền (VNĐ)</th>
                  <th style={{ width: "125px", textAlign: "center", whiteSpace: "nowrap" }}>Trạng thái TT</th>
                  <th style={{ width: "155px", textAlign: "center", whiteSpace: "nowrap" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "32px", color: "var(--muted)" }}>
                      {isLoading ? "Đang tải dữ liệu..." : "Chưa có chứng từ nào phù hợp với bộ lọc."}
                    </td>
                  </tr>
                ) : (
                  pagedInvoices.map((inv) => {
                    const isVat = inv.docType === "VAT_INVOICE" || inv.voucherNo?.startsWith("VAT") || /^\d{7,8}$/.test(inv.voucherNo);
                    const isCashSlip = inv.voucherNo?.startsWith("PC-") || inv.costCategory === "OVERHEAD";
                    const docLabel = isVat ? "HĐ VAT" : isCashSlip ? "Phiếu chi" : "Phiếu cân";

                    const costCatLabel =
                      inv.costCategory === "RAW_MATERIAL"
                        ? "Nguyên liệu (Cơm dừa)"
                        : inv.costCategory === "PROCESSING"
                        ? `Vận hành (${inv.processStage === "EP" ? "Nhân công" : inv.processStage === "LOC" ? "Điện nước" : "CSVC"})`
                        : "Chi phí phát sinh";

                    const costCatColor =
                      inv.costCategory === "RAW_MATERIAL"
                        ? "#065f46"
                        : inv.costCategory === "PROCESSING"
                        ? "#1e40af"
                        : "#854d0e";

                    const costCatBg =
                      inv.costCategory === "RAW_MATERIAL"
                        ? "#dcfce7"
                        : inv.costCategory === "PROCESSING"
                        ? "#dbeafe"
                        : "#fef9c3";

                    return (
                      <tr key={inv.id}>
                        {/* 1. Chứng từ */}
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "nowrap" }}>
                            <strong style={{ fontFamily: "monospace", fontSize: "13px", color: "#0f172a", whiteSpace: "nowrap" }}>
                              {inv.voucherNo}
                            </strong>
                            <span
                              style={{
                                display: "inline-block",
                                padding: "1px 6px",
                                borderRadius: "4px",
                                fontSize: "10.5px",
                                fontWeight: 600,
                                background: "#f1f5f9",
                                color: "#475569",
                                border: "1px solid #e2e8f0",
                                whiteSpace: "nowrap"
                              }}
                            >
                              {docLabel}
                            </span>
                          </div>
                          <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "3px", whiteSpace: "nowrap" }}>
                            {inv.voucherDate} {inv.invoiceSeries ? `• KH: ${inv.invoiceSeries}` : ""}
                            {inv.attachments && inv.attachments.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setDetailInvoice(inv)}
                                title={`Có ${inv.attachments.length} tệp đính kèm - Bấm để xem`}
                                style={{
                                  marginLeft: "6px",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "2px",
                                  padding: "1px 5px",
                                  borderRadius: "4px",
                                  background: "#ecfdf5",
                                  color: "#059669",
                                  border: "1px solid #a7f3d0",
                                  fontSize: "10.5px",
                                  fontWeight: 700,
                                  cursor: "pointer"
                                }}
                              >
                                <AppIcon name="Paperclip" size={10} />
                                {inv.attachments.length}
                              </button>
                            )}
                          </div>
                        </td>

                        {/* 2. Đối tác / Diễn giải */}
                        <td>
                          <div style={{ fontWeight: 600, color: "#1e293b", fontSize: "13px" }}>{inv.supplierName}</div>
                          {inv.description && (
                            <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "3px", lineHeight: "1.3" }}>
                              {inv.description}
                            </div>
                          )}
                          {inv.vehiclePlate && (
                            <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>
                              Xe: {inv.vehiclePlate}
                            </div>
                          )}
                        </td>

                        {/* 3. Phân loại */}
                        <td>
                          <span
                            style={{
                              display: "inline-block",
                              fontSize: "11px",
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: "4px",
                              color: costCatColor,
                              background: costCatBg,
                              whiteSpace: "nowrap"
                            }}
                          >
                            {costCatLabel}
                          </span>
                          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "3px", whiteSpace: "nowrap" }}>
                            {inv.allocationMode === "BATCH" ? "Theo mẻ ép" : "Theo tháng"}
                          </div>
                        </td>

                        {/* 4. Khối lượng & Đơn giá */}
                        <td style={{ textAlign: "right" }}>
                          <div style={{ fontWeight: 600, color: "#0f172a", fontSize: "13px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                            {inv.netWeightKg ? `${inv.netWeightKg.toLocaleString("vi-VN")} kg` : "—"}
                          </div>
                          <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "2px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                            {inv.unitPrice ? `× ${inv.unitPrice.toLocaleString("vi-VN")} đ` : "—"}
                          </div>
                        </td>

                        {/* 5. Tổng tiền */}
                        <td style={{ textAlign: "right" }}>
                          <div style={{ fontWeight: 700, color: "#0f172a", fontSize: "13.5px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                            {currency.format(inv.totalAmount)}
                          </div>
                        </td>

                        {/* 6. Trạng thái */}
                        <td style={{ textAlign: "center" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "3px 9px",
                              borderRadius: "9999px",
                              fontSize: "11px",
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                              background: inv.paymentStatus === "PAID" ? "#dcfce7" : "#fee2e2",
                              color: inv.paymentStatus === "PAID" ? "#15803d" : "#b91c1c"
                            }}
                          >
                            {inv.paymentStatus === "PAID" ? "Đã thanh toán" : "Chưa thanh toán"}
                          </span>
                        </td>

                        {/* 7. Thao tác */}
                        <td style={{ textAlign: "center" }}>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 4, justifyContent: "center" }}>
                            <button
                              type="button"
                              className="button"
                              title={inv.docType === "PURCHASE_SLIP" ? "Xem & In Bảng kê Mẫu 01/TNDN (A4)" : "Xem & In Hóa đơn GTGT (A4)"}
                              onClick={() =>
                                setPrintDoc({
                                  mode: inv.docType === "PURCHASE_SLIP" ? "PURCHASE_SLIP_01_TNDN" : "VAT_INVOICE_IN",
                                  voucherNo: inv.voucherNo,
                                  voucherDate: inv.voucherDate,
                                  invoiceTemplate: inv.invoiceTemplate || "1",
                                  invoiceSeries: inv.invoiceSeries,
                                  taxAuthorityCode: inv.taxAuthorityCode,
                                  paymentMethodLabel: inv.paymentMethodLabel || (inv.docType === "VAT_INVOICE" ? "CK" : "TM"),
                                  counterpartyName: inv.supplierName,
                                  counterpartyTaxCode: inv.taxCode,
                                  counterpartyIdNo: inv.counterpartyIdNo,
                                  counterpartyAddress: inv.counterpartyAddress,
                                  vehiclePlate: inv.vehiclePlate,
                                  itemName: inv.costCategory === "RAW_MATERIAL" ? "Cơm dừa nguyên liệu" : inv.description || "Chi phí vận hành xưởng",
                                  unit: inv.netWeightKg ? "kg" : "Gói",
                                  quantity: inv.netWeightKg || 1,
                                  unitPrice: inv.unitPrice || inv.subtotal,
                                  subtotal: inv.subtotal,
                                  vatRateLabel: inv.vatRateLabel || (inv.vatRate ? `${inv.vatRate}%` : "KCT"),
                                  vatAmount: inv.vatAmount || 0,
                                  totalAmount: inv.totalAmount,
                                  description: inv.description
                                })
                              }
                              style={{ padding: "3px 6px", fontSize: "11px", display: "inline-flex", alignItems: "center" }}
                            >
                              <AppIcon name="Printer" size={12} />
                            </button>
                          {inv.paymentStatus === "UNPAID" ? (
                            <div style={{ display: "flex", gap: "4px", justifyContent: "center" }}>
                              <button
                                type="button"
                                className="button"
                                onClick={() => handleCreatePayment(inv, "cash")}
                                title="Lập phiếu chi tiền mặt ngay cho thương lái"
                                style={{
                                  padding: "3px 6px",
                                  fontSize: "11px",
                                  background: "#f0fdf4",
                                  color: "#166534",
                                  border: "1px solid #bbf7d0",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "3px",
                                  whiteSpace: "nowrap"
                                }}
                              >
                                <AppIcon name="Coins" size={11} />
                                Tiền mặt
                              </button>
                              <button
                                type="button"
                                className="button"
                                onClick={() => handleCreatePayment(inv, "bank")}
                                title="Lập lệnh chuyển khoản ngân hàng (Báo nợ)"
                                style={{
                                  padding: "3px 6px",
                                  fontSize: "11px",
                                  background: "#eff6ff",
                                  color: "#1e40af",
                                  border: "1px solid #bfdbfe",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "3px",
                                  whiteSpace: "nowrap"
                                }}
                              >
                                <AppIcon name="Landmark" size={11} />
                                Ngân hàng
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="button"
                              onClick={() => {
                                openDetailDrawer(inv);
                              }}
                              title="Xem chi tiết chứng từ"
                              style={{
                                padding: "3px 8px",
                                fontSize: "11px",
                                color: "#475569",
                                background: "#f8fafc",
                                border: "1px solid #e2e8f0",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                whiteSpace: "nowrap"
                              }}
                            >
                              <AppIcon name="FileText" size={12} />
                              Chi tiết
                            </button>
                          )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

        {/* Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredInvoices.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
        />
      </section>
      </div>

      {/* Slide-over Detail Drawer (4-Part ERP Layout) */}
      {detailInvoice && (() => {
        const isVat = detailInvoice.docType === "VAT_INVOICE" || detailInvoice.voucherNo?.startsWith("VAT") || /^\d{7,8}$/.test(detailInvoice.voucherNo);
        const isCashSlip = detailInvoice.voucherNo?.startsWith("PC-") || detailInvoice.costCategory === "OVERHEAD";
        const docBadgeLabel = isVat ? "Hóa đơn VAT" : isCashSlip ? "Phiếu chi" : "Phiếu cân";

        const costCatLabel =
          detailInvoice.costCategory === "RAW_MATERIAL"
            ? "Nguyên liệu (Cơm dừa)"
            : detailInvoice.costCategory === "PROCESSING"
            ? `Vận hành (${detailInvoice.processStage === "EP" ? "Nhân công" : detailInvoice.processStage === "LOC" ? "Điện nước" : "CSVC"})`
            : "Chi phí phát sinh";

        const lineBaseAmount = detailInvoice.netWeightKg && detailInvoice.unitPrice
          ? Math.round(detailInvoice.netWeightKg * detailInvoice.unitPrice)
          : detailInvoice.subtotal;

        return (
          <div
            onClick={() => setDetailInvoice(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.45)",
              zIndex: 50,
              display: "flex",
              justifyContent: "flex-end"
            }}
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(600px, 100vw)",
                height: "100vh",
                background: "#ffffff",
                boxShadow: "-10px 0 30px rgba(15, 23, 42, 0.18)",
                display: "flex",
                flexDirection: "column",
                borderLeft: "1px solid #e2e8f0"
              }}
            >
              {/* 1. FIXED HEADER */}
              <div style={{ padding: "16px 20px", borderBottom: "1px solid #e2e8f0", background: "#f8fafc", flexShrink: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 800, fontFamily: "monospace", color: "#0f172a" }}>
                        {detailInvoice.voucherNo}
                      </h3>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: "6px",
                          fontSize: "11px",
                          fontWeight: 700,
                          background: "#e2e8f0",
                          color: "#334155"
                        }}
                      >
                        {docBadgeLabel}
                      </span>
                      <span
                        style={{
                          padding: "2px 9px",
                          borderRadius: "9999px",
                          fontSize: "11px",
                          fontWeight: 700,
                          background: detailInvoice.paymentStatus === "PAID" ? "#dcfce7" : "#fee2e2",
                          color: detailInvoice.paymentStatus === "PAID" ? "#15803d" : "#b91c1c"
                        }}
                      >
                        {detailInvoice.paymentStatus === "PAID" ? "Đã thanh toán" : "Chưa thanh toán"}
                      </span>
                    </div>
                    <div style={{ fontSize: "13px", color: "#475569", marginTop: "6px" }}>
                      Ngày lập: <strong>{detailInvoice.voucherDate}</strong> • Đối tác: <strong style={{ color: "#0f172a" }}>{detailInvoice.supplierName}</strong>
                      {(() => {
                        const sup = suppliersList.find((s) => s.name === detailInvoice.supplierName);
                        const phone = normalizeZaloPhone(sup?.phone);
                        if (!phone) return null;
                        return (
                          <span style={{ display: "inline-flex", gap: 5, marginLeft: 8, verticalAlign: "middle" }}>
                            {isMobileDevice ? (
                              <a
                                href={`tel:${phone}`}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 3,
                                  padding: "2px 8px",
                                  borderRadius: 6,
                                  background: "#059669",
                                  color: "#ffffff",
                                  fontSize: 11,
                                  fontWeight: 700,
                                  textDecoration: "none"
                                }}
                              >
                                <AppIcon name="PhoneCall" size={11} />
                                Gọi SIM
                              </a>
                            ) : (
                              <button
                                type="button"
                                disabled
                                title="Gọi SIM chỉ khả dụng trên điện thoại"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 3,
                                  padding: "2px 8px",
                                  borderRadius: 6,
                                  background: "#f1f5f9",
                                  color: "#94a3b8",
                                  border: "1px solid #e2e8f0",
                                  fontSize: 11,
                                  fontWeight: 600,
                                  cursor: "not-allowed"
                                }}
                              >
                                <AppIcon name="PhoneCall" size={11} />
                                Gọi SIM
                              </button>
                            )}
                            <a
                              href={`https://zalo.me/${phone}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 3,
                                padding: "2px 8px",
                                borderRadius: 6,
                                background: "#0068FF",
                                color: "#ffffff",
                                fontSize: 11,
                                fontWeight: 700,
                                textDecoration: "none"
                              }}
                            >
                              <AppIcon name="MessageCircle" size={11} />
                              Gọi Zalo
                            </a>
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailInvoice(null)}
                    title="Đóng"
                    style={{ border: "1px solid #cbd5e1", background: "#ffffff", borderRadius: "8px", padding: "6px", cursor: "pointer", color: "#475569" }}
                  >
                    <AppIcon name="X" size={16} />
                  </button>
                </div>
              </div>

              {/* SCROLLABLE BODY */}
              <div style={{ flex: 1, overflowY: "auto", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "18px" }}>
                {/* 2. THÔNG TIN ĐỊNH LƯỢNG & BẢNG TÍNH THÀNH TIỀN */}
                <section>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                    <h4 style={{ margin: 0, fontSize: "13.5px", fontWeight: 700, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                      Thông tin định lượng &amp; Bảng tính thành tiền
                    </h4>
                    {drawerEditMode && (
                      <span style={{ fontSize: "11px", fontWeight: 700, color: "#0369a1", background: "#e0f2fe", padding: "2px 8px", borderRadius: "4px" }}>
                        Đang chỉnh sửa
                      </span>
                    )}
                  </div>

                  {drawerEditMode ? (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", background: "#f8fafc", padding: "12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "12.5px" }}>
                      <div style={{ gridColumn: "span 2" }}>
                        <label style={{ display: "block", fontWeight: 600, marginBottom: 3 }}>Đối tác / Thương lái</label>
                        <input type="text" value={drawerEditForm.supplierName} onChange={(e) => setDrawerEditForm((p) => ({ ...p, supplierName: e.target.value }))} style={{ width: "100%", padding: "6px 8px" }} />
                      </div>
                      <div>
                        <label style={{ display: "block", fontWeight: 600, marginBottom: 3 }}>Ngày lập</label>
                        <input type="date" value={drawerEditForm.voucherDate} onChange={(e) => setDrawerEditForm((p) => ({ ...p, voucherDate: e.target.value }))} style={{ width: "100%", padding: "6px 8px" }} />
                      </div>
                      <div>
                        <label style={{ display: "block", fontWeight: 600, marginBottom: 3 }}>Tổng tiền (VNĐ)</label>
                        <input type="number" value={drawerEditForm.totalAmount} onChange={(e) => setDrawerEditForm((p) => ({ ...p, totalAmount: e.target.value }))} style={{ width: "100%", padding: "6px 8px" }} />
                      </div>
                      <div>
                        <label style={{ display: "block", fontWeight: 600, marginBottom: 3 }}>Khối lượng (kg)</label>
                        <input type="number" value={drawerEditForm.netWeightKg} onChange={(e) => setDrawerEditForm((p) => ({ ...p, netWeightKg: e.target.value }))} style={{ width: "100%", padding: "6px 8px" }} />
                      </div>
                      <div>
                        <label style={{ display: "block", fontWeight: 600, marginBottom: 3 }}>Đơn giá (đ/kg)</label>
                        <input type="number" value={drawerEditForm.unitPrice} onChange={(e) => setDrawerEditForm((p) => ({ ...p, unitPrice: e.target.value }))} style={{ width: "100%", padding: "6px 8px" }} />
                      </div>
                      <div style={{ gridColumn: "span 2" }}>
                        <label style={{ display: "block", fontWeight: 600, marginBottom: 3 }}>Diễn giải / Ghi chú</label>
                        <textarea rows={2} value={drawerEditForm.description} onChange={(e) => setDrawerEditForm((p) => ({ ...p, description: e.target.value }))} style={{ width: "100%", padding: "6px 8px" }} />
                      </div>
                      <div style={{ gridColumn: "span 2", display: "flex", justifyContent: "flex-end", gap: "8px" }}>
                        <button type="button" className="button" onClick={() => setDrawerEditMode(false)}>Hủy</button>
                        <button type="button" className="button primary" disabled={drawerSaving} onClick={handleSaveDrawerEdit}>
                          {drawerSaving ? "Đang lưu..." : "Lưu thay đổi"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", background: "#f8fafc", padding: "12px", borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "12.5px", marginBottom: "10px" }}>
                        <div>
                          <span style={{ color: "#64748b" }}>Nhóm chi phí:</span>
                          <div style={{ fontWeight: 700, color: "#0f172a", marginTop: 2 }}>{costCatLabel}</div>
                        </div>
                        <div>
                          <span style={{ color: "#64748b" }}>Chế độ phân bổ:</span>
                          <div style={{ fontWeight: 700, color: "#0f172a", marginTop: 2 }}>
                            {detailInvoice.allocationMode === "BATCH" ? "Theo mẻ ép" : "Theo tháng"}
                            {detailInvoice.batchCode ? ` (${detailInvoice.batchCode})` : ""}
                          </div>
                        </div>
                        <div>
                          <span style={{ color: "#64748b" }}>Biển số xe cân:</span>
                          <div style={{ fontWeight: 600, color: "#0f172a", marginTop: 2 }}>{detailInvoice.vehiclePlate || "—"}</div>
                        </div>
                        <div>
                          <span style={{ color: "#64748b" }}>MST / Ký hiệu HĐ:</span>
                          <div style={{ fontWeight: 600, color: "#0f172a", marginTop: 2 }}>
                            {detailInvoice.taxCode || "—"} {detailInvoice.invoiceSeries ? `• ${detailInvoice.invoiceSeries}` : ""}
                          </div>
                        </div>
                      </div>

                      <div style={{ border: "1px solid #e2e8f0", borderRadius: "8px", overflow: "hidden", fontSize: "13px" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse" }}>
                          <tbody>
                            <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                              <td style={{ padding: "8px 12px", color: "#64748b" }}>Khối lượng tịnh</td>
                              <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                                {detailInvoice.netWeightKg ? `${detailInvoice.netWeightKg.toLocaleString("vi-VN")} kg` : "—"}
                              </td>
                            </tr>
                            <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                              <td style={{ padding: "8px 12px", color: "#64748b" }}>Đơn giá</td>
                              <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                                {detailInvoice.unitPrice ? `${detailInvoice.unitPrice.toLocaleString("vi-VN")} đ/kg` : "—"}
                              </td>
                            </tr>
                            <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                              <td style={{ padding: "8px 12px", color: "#64748b" }}>Thành tiền hàng</td>
                              <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                                {currency.format(lineBaseAmount)}
                              </td>
                            </tr>
                            {detailInvoice.handlingFee !== undefined && detailInvoice.handlingFee > 0 && (
                              <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                                <td style={{ padding: "8px 12px", color: "#64748b" }}>Phụ phí / Bốc xếp</td>
                                <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                                  +{currency.format(detailInvoice.handlingFee)}
                                </td>
                              </tr>
                            )}
                            {detailInvoice.vatAmount !== undefined && detailInvoice.vatAmount > 0 && (
                              <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                                <td style={{ padding: "8px 12px", color: "#64748b" }}>Thuế VAT ({detailInvoice.vatRate || 0}%)</td>
                                <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                                  +{currency.format(detailInvoice.vatAmount)}
                                </td>
                              </tr>
                            )}
                            <tr style={{ background: "#ecfdf5" }}>
                              <td style={{ padding: "10px 12px", fontWeight: 800, color: "#065f46" }}>TỔNG TIỀN THANH TOÁN</td>
                              <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 800, fontSize: "15px", color: "#065f46", fontVariantNumeric: "tabular-nums" }}>
                                {currency.format(detailInvoice.totalAmount)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      <div style={{ marginTop: "10px", padding: "10px 12px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "12.5px", color: "#334155" }}>
                        <span style={{ color: "#64748b", fontWeight: 600 }}>Ghi chú / Diễn giải: </span>
                        {detailInvoice.description || "Không có ghi chú."}
                      </div>
                    </>
                  )}
                </section>

                {/* 3. LỊCH SỬ THANH TOÁN & CHỨNG TỪ LIÊN QUAN */}
                <section>
                  <h4 style={{ margin: "0 0 10px", fontSize: "13.5px", fontWeight: 700, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                    Lịch sử thanh toán &amp; Chứng từ liên quan
                  </h4>

                  {detailInvoice.paymentVouchers && detailInvoice.paymentVouchers.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {detailInvoice.paymentVouchers.map((pv) => (
                        <div
                          key={pv.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "10px 12px",
                            borderRadius: "8px",
                            border: "1px solid #bbf7d0",
                            background: "#f0fdf4",
                            fontSize: "12.5px"
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700, color: "#166534", fontFamily: "monospace" }}>
                              {pv.voucherNo} • {pv.voucherType === "BN" ? "Ngân hàng (BN)" : "Tiền mặt (PC)"}
                            </div>
                            <div style={{ fontSize: "11.5px", color: "#475569", marginTop: 2 }}>
                              Ngày TT: {pv.voucherDate}
                            </div>
                          </div>
                          <strong style={{ color: "#15803d", fontVariantNumeric: "tabular-nums" }}>
                            {currency.format(pv.totalAmount)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  ) : detailInvoice.paymentStatus === "PAID" ? (
                    <div style={{ padding: "10px 12px", borderRadius: "8px", background: "#f0fdf4", border: "1px solid #bbf7d0", fontSize: "12.5px", color: "#166534" }}>
                      Đã tất toán đầy đủ ({detailInvoice.paymentVoucherNo || "Thanh toán trực tiếp"}).
                    </div>
                  ) : (
                    <div style={{ padding: "12px", borderRadius: "8px", background: "#fef2f2", border: "1px solid #fecaca" }}>
                      <div style={{ fontSize: "12.5px", color: "#b91c1c", fontWeight: 600, marginBottom: "8px" }}>
                        Chứng từ này chưa được thanh toán. Bạn có thể lập phiếu chi ngay:
                      </div>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="button"
                          onClick={async () => {
                            await handleCreatePayment(detailInvoice, "cash");
                            setDetailInvoice(null);
                          }}
                          style={{ padding: "6px 12px", fontSize: "12px", background: "#ffffff", color: "#166534", border: "1px solid #86efac", display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}
                        >
                          <AppIcon name="Coins" size={14} />
                          Thanh toán Tiền mặt (PC)
                        </button>
                        <button
                          type="button"
                          className="button"
                          onClick={async () => {
                            await handleCreatePayment(detailInvoice, "bank");
                            setDetailInvoice(null);
                          }}
                          style={{ padding: "6px 12px", fontSize: "12px", background: "#ffffff", color: "#1e40af", border: "1px solid #93c5fd", display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}
                        >
                          <AppIcon name="Landmark" size={14} />
                          Thanh toán Ngân hàng (BN)
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* 4. TỆP ĐÍNH KÈM (CHO PHÉP TẢI BỔ SUNG NGAY TRONG DRAWER) */}
                <section>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                    <h4 style={{ margin: 0, fontSize: "13.5px", fontWeight: 700, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.03em", display: "flex", alignItems: "center", gap: "6px" }}>
                      <AppIcon name="Paperclip" size={14} style={{ color: "#059669" }} />
                      Tệp đính kèm ({detailInvoice.attachments?.length || 0})
                    </h4>
                    <div>
                      <button
                        type="button"
                        className="button"
                        disabled={drawerUploading}
                        onClick={() => drawerFileInputRef.current?.click()}
                        style={{ padding: "4px 10px", fontSize: "11.5px", background: "#ecfdf5", color: "#059669", border: "1px solid #a7f3d0", fontWeight: 700 }}
                      >
                        <AppIcon name="Upload" size={12} />
                        {drawerUploading ? "Đang tải..." : "+ Tải thêm tệp"}
                      </button>
                      <input
                        ref={drawerFileInputRef}
                        type="file"
                        multiple
                        accept=".pdf,.xml,.jpg,.jpeg,.png,.webp"
                        onChange={(e) => handleDrawerUploadMore(e.target.files)}
                        style={{ display: "none" }}
                      />
                    </div>
                  </div>

                  {!detailInvoice.attachments || detailInvoice.attachments.length === 0 ? (
                    <div style={{ padding: "14px", textAlign: "center", background: "#f8fafc", borderRadius: "8px", border: "1px dashed #cbd5e1", color: "#64748b", fontSize: "12.5px" }}>
                      Chưa có tệp đính kèm. Bấm "+ Tải thêm tệp" để bổ sung bản PDF/XML/Ảnh.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {detailInvoice.attachments.map((att, idx) => {
                        const lower = (att.originalName || att.fileName).toLowerCase();
                        const isPreviewable = lower.endsWith(".pdf") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".png") || lower.endsWith(".webp");
                        const downloadHref = att.id
                          ? `http://localhost:4000/api/purchasing/attachments/${att.id}/download`
                          : att.fileUrl;

                        return (
                          <div
                            key={att.id || idx}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: "10px",
                              padding: "10px 12px",
                              borderRadius: "8px",
                              border: "1px solid #e2e8f0",
                              background: "#ffffff"
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: "12.5px", color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {att.originalName}
                              </div>
                              <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px", fontFamily: "monospace" }}>
                                {att.fileName} • {formatFileSize(att.size)}
                              </div>
                            </div>

                            <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                              {isPreviewable && (
                                <button
                                  type="button"
                                  className="button"
                                  onClick={() => openFilePreview(att)}
                                  style={{ padding: "4px 9px", fontSize: "11.5px", background: "#f0f9ff", color: "#0369a1", border: "1px solid #bae6fd", display: "inline-flex", alignItems: "center", gap: "4px" }}
                                >
                                  <AppIcon name="Eye" size={12} />
                                  Xem
                                </button>
                              )}
                              <a
                                href={downloadHref}
                                download={att.originalName}
                                target="_blank"
                                rel="noreferrer"
                                className="button"
                                style={{ padding: "4px 9px", fontSize: "11.5px", background: "#f8fafc", color: "#0f172a", border: "1px solid #cbd5e1", display: "inline-flex", alignItems: "center", gap: "4px", textDecoration: "none" }}
                              >
                                <AppIcon name="Download" size={12} />
                                Tải
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>

              {/* STICKY FOOTER ACTIONS */}
              <div
                style={{
                  padding: "12px 20px",
                  borderTop: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                  flexShrink: 0
                }}
              >
                <button
                  type="button"
                  className="button"
                  onClick={() => handleDeleteInvoice(detailInvoice)}
                  style={{
                    padding: "7px 12px",
                    fontSize: "12.5px",
                    background: "#fef2f2",
                    color: "#dc2626",
                    border: "1px solid #fecaca",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    fontWeight: 600
                  }}
                >
                  <AppIcon name="Trash2" size={14} />
                  Xóa chứng từ
                </button>

                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="button"
                    onClick={() => handlePrintVoucher(detailInvoice)}
                    style={{
                      padding: "7px 14px",
                      fontSize: "12.5px",
                      background: "#ffffff",
                      color: "#0f172a",
                      border: "1px solid #cbd5e1",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      fontWeight: 600
                    }}
                  >
                    <AppIcon name="Printer" size={14} />
                    In phiếu
                  </button>
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => setDrawerEditMode((v) => !v)}
                    style={{
                      padding: "7px 14px",
                      fontSize: "12.5px",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      fontWeight: 600
                    }}
                  >
                    <AppIcon name="Edit" size={14} />
                    {drawerEditMode ? "Đóng sửa" : "Chỉnh sửa"}
                  </button>
                </div>
              </div>
            </aside>
          </div>
        );
      })()}

      {/* Inline File Preview Modal (Images & PDF) */}
      {previewFile && (
        <div
          onClick={closeFilePreview}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.72)",
            zIndex: 60,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px"
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#ffffff",
              borderRadius: "12px",
              width: "100%",
              maxWidth: "880px",
              height: "85vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 25px 50px -12px rgba(0,0,0,0.35)"
            }}
          >
            <div style={{ padding: "12px 16px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: "14px", color: "#0f172a" }}>{previewFile.name}</strong>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <a
                  href={previewFile.url}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: "12px", color: "#0369a1", fontWeight: 600, textDecoration: "none" }}
                >
                  Mở tab mới ↗
                </a>
                <button
                  type="button"
                  onClick={closeFilePreview}
                  style={{ border: "none", background: "#f1f5f9", borderRadius: "6px", padding: "6px", cursor: "pointer", color: "#475569" }}
                >
                  <AppIcon name="X" size={16} />
                </button>
              </div>
            </div>
            <div style={{ flex: 1, background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center", overflow: "auto", padding: "12px" }}>
              {previewFile.mimeType.includes("pdf") || previewFile.name.toLowerCase().endsWith(".pdf") ? (
                <iframe src={previewFile.url} title={previewFile.name} style={{ width: "100%", height: "100%", border: "none", borderRadius: "6px", background: "#fff" }} />
              ) : (
                <img src={previewFile.url} alt={previewFile.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: "6px" }} />
              )}
            </div>
          </div>
        </div>
      )}
      <LegalInvoicePrintModal data={printDoc} onClose={() => setPrintDoc(null)} />
    </AppShell>
  );
}
