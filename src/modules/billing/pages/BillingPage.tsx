import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { getAlanubeProductionConfiguration } from "@/modules/billing/services/alanube-connection-api";
import { getAlegraConnectionConfiguration } from "@/modules/billing/services/alegra-connection-api";
import { WorkspaceBusinessTitle } from "@/shared/components/retail/WorkspaceBusinessTitle";
import workspaceVisual from "@/shared/components/retail/WorkspaceVisual.module.css";
import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { useDeferredValue, useMemo, useState } from "react";
import { Download, FileCog, ReceiptText } from "lucide-react";
import { BillingDocumentDrawer } from "@/modules/billing/components/BillingDocumentDrawer";
import { CreateBillingInvoiceDrawer } from "@/modules/billing/components/CreateBillingInvoiceDrawer";
import {
  getBillingCopy,
  getBillingInvoiceStatusLabel,
  getBillingInvoiceTypeLabel,
  getBillingPaymentMethodLabel,
  getBillingStatusLabel,
} from "@/modules/billing/i18n/billing-copy";
import {
  useBillingConfigurationQuery,
  useBillingDocumentDetailQuery,
  useBillingDocumentsQuery,
  useCollectBillingDocumentMutation,
  useCreateBillingInvoiceMutation,
  useDownloadBillingReceiptMutation,
  useDownloadBillingReportMutation,
} from "@/modules/billing/hooks/use-billing-query";
import type {
  BillingCollectionInput,
  BillingDocumentStatus,
  BillingDocumentStatusFilter,
  BillingInvoiceStatus,
  BillingInvoiceType,
  CreateBillingInvoiceInput,
} from "@/modules/billing/types/billing";
import {
  formatBillingCurrency,
  formatBillingDateTime,
} from "@/modules/billing/utils/format-billing";
import { useCurrentCashRegisterQuery } from "@/modules/cash-register/hooks/use-cash-register-query";
import { useCustomersQuery } from "@/modules/customers/hooks/use-customers-query";
import { downloadSaleReturnCreditNote } from "@/modules/sales/services/sales-api";
import { MetricCard } from "@/shared/components/ui/MetricCard";
import { AsyncStateBlock } from "@/shared/components/states/AsyncStateBlock";
import { AppButton } from "@/shared/components/ui/AppButton";
import { RetailEmptyState } from "@/shared/components/retail/RetailEmptyState";
import retailStyles from "@/shared/components/retail/RetailUI.module.css";
import { useAppTranslation } from "@/shared/i18n/use-app-translation";
import { downloadBlobFile } from "@/shared/utils/download-blob-file";
import { downloadCsvAsWorkbook } from "@/shared/utils/download-workbook";
import styles from "./BillingPage.module.css";

function getPaymentStatusClassName(status: BillingDocumentStatus) {
  if (status === "PAID") {
    return styles.statusPaid;
  }

  if (status === "PARTIAL") {
    return styles.statusPartial;
  }

  if (status === "PENDING") {
    return styles.statusPending;
  }

  if (status === "OVERDUE") {
    return styles.statusOverdue;
  }

  return styles.statusCancelled;
}

function getInvoiceStatusClassName(
  status:
    | "DRAFT"
    | "PENDING"
    | "SENT"
    | "APPROVED"
    | "REJECTED"
    | "CANCELLED",
) {
  if (status === "APPROVED") {
    return styles.statusApproved;
  }

  if (status === "PENDING" || status === "SENT") {
    return styles.statusPending;
  }

  if (status === "REJECTED") {
    return styles.statusRejected;
  }

  if (status === "CANCELLED") {
    return styles.statusCancelled;
  }

  return styles.statusDraft;
}

export function BillingPage() {
  const { languageCode } = useAppTranslation();
  const copy = getBillingCopy(languageCode);
  const isEnglish = languageCode === "en";
  const paymentMethodLabel = isEnglish ? "Payment method" : "Medio de pago";
  const [searchValue, setSearchValue] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [selectedStatus, setSelectedStatus] =
    useState<BillingDocumentStatusFilter>("ALL");
  const [documentType, setDocumentType] = useState<BillingInvoiceType | "">("");
  const [fiscalStatus, setFiscalStatus] = useState<BillingInvoiceStatus | "">("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [activeDocumentId, setSelectedDocumentId] = useState<string | null>(null);
  const [isCreateInvoiceOpen, setIsCreateInvoiceOpen] = useState(false);
  const [isExportingReport, setIsExportingReport] = useState(false);
  const [reportError, setReportError] = useState<string>();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const linkedInvoiceId = params.get("invoice");
  const selectedDocumentId = activeDocumentId ?? (linkedInvoiceId && /^[1-9]\d{0,9}$/.test(linkedInvoiceId) ? linkedInvoiceId : null);
  const saleForInvoice = params.get("sale")?.trim().slice(0, 40) || "";
  const deferredSearchValue = useDeferredValue(searchValue.trim());
  const filters = useMemo(
    () => ({
      search: deferredSearchValue || undefined,
      customerId: selectedCustomerId || undefined,
      status: selectedStatus,
      invoiceStatus: fiscalStatus || undefined,
      type: documentType || undefined,
      from: fromDate || undefined,
      to: toDate || undefined,
    }),
    [deferredSearchValue, selectedCustomerId, selectedStatus, fiscalStatus, documentType, fromDate, toDate],
  );
  const billingQuery = useBillingDocumentsQuery(filters);
  const billingConfigurationQuery = useBillingConfigurationQuery();
  const detailQuery = useBillingDocumentDetailQuery(selectedDocumentId);
  const customersQuery = useCustomersQuery();
  const currentCashRegisterQuery = useCurrentCashRegisterQuery();
  const collectMutation = useCollectBillingDocumentMutation();
  const user = useAuthSessionStore((state) => state.user);
  const businessId = user?.businessId ?? "";
  const canCreateInvoice = !!user && user.role !== "ACCOUNTANT";
  const canManageAlegra = user?.role === "OWNER" || user?.role === "ADMIN";
  const alegraConfiguration = useQuery({
    queryKey: ["billing", "alegra", businessId],
    queryFn: () => getAlegraConnectionConfiguration(businessId),
    enabled: import.meta.env.DEV && Boolean(businessId && canManageAlegra),
    retry: false,
  });
  const alanubeConfiguration = useQuery({
    queryKey: ["billing", "alanube-production", businessId],
    queryFn: () => getAlanubeProductionConfiguration(businessId),
    enabled: Boolean(businessId && canManageAlegra),
    retry: false,
  });
  const createInvoiceMutation = useCreateBillingInvoiceMutation(businessId);
  const receiptMutation = useDownloadBillingReceiptMutation();
  const reportMutation = useDownloadBillingReportMutation();
  const documents = billingQuery.data ?? [];
  const customers = customersQuery.data ?? [];
  const configuration = billingConfigurationQuery.data ?? null;
  const currentCashRegister = currentCashRegisterQuery.data ?? null;
  const totalBilled = documents.reduce(
    (accumulator, document) => accumulator + document.netTotal,
    0,
  );
  const totalPaid = documents.reduce(
    (accumulator, document) => accumulator + document.paidAmount,
    0,
  );
  const totalPending = documents.reduce(
    (accumulator, document) => accumulator + document.balance,
    0,
  );
  const overdueCount = documents.filter(
    (document) => document.paymentStatus === "OVERDUE",
  ).length;
  const showDocuments = billingQuery.isSuccess || documents.length > 0;
  const failedSupportingQueries = [billingConfigurationQuery, customersQuery, currentCashRegisterQuery]
    .filter((query) => query.isError);
  const retryLabel = isEnglish ? "Try again" : "Reintentar";
  const loadingDocuments = isEnglish ? "Loading billing documents…" : "Cargando comprobantes…";

  async function handleDownloadReport() {
    setIsExportingReport(true);
    setReportError(undefined);
    try {
      await downloadCsvAsWorkbook(reportMutation.mutateAsync(filters), {
        title: isEnglish ? "Billing report" : "Reporte de facturación",
        filename: "billing-report.xlsx",
        formats: { 5: "money", 6: "money", 7: "money", 8: "money", 9: "money", 11: "utc" },
      });
    } catch {
      setReportError(isEnglish ? "We could not download the Excel report." : "No pudimos descargar el reporte en Excel.");
    } finally {
      setIsExportingReport(false);
    }
  }

  async function handleDownloadReceipt(documentId: string) {
    const { blob, filename } = await receiptMutation.mutateAsync(documentId);

    downloadBlobFile(blob, filename ?? `${documentId}-receipt.html`);
  }

  async function handleDownloadCreditNote(returnId: string) {
    const selectedDocument = detailQuery.data;

    if (!selectedDocument?.saleId) {
      return;
    }

    const { blob, filename } = await downloadSaleReturnCreditNote(
      selectedDocument.saleId,
      returnId,
    );

    downloadBlobFile(blob, filename ?? `nota-credito-${returnId}.html`);
  }

  async function handlePrintReceipt(documentId: string) {
    const { blob } = await receiptMutation.mutateAsync(documentId);
    const receiptUrl = URL.createObjectURL(blob);
    const printWindow = window.open(receiptUrl, "_blank", "noopener,noreferrer");

    if (!printWindow) {
      URL.revokeObjectURL(receiptUrl);
      return;
    }

    printWindow.onload = () => {
      printWindow.focus();
      printWindow.print();
    };

    setTimeout(() => {
      URL.revokeObjectURL(receiptUrl);
    }, 60000);
  }

  async function handleCollectPayment(input: BillingCollectionInput) {
    if (!selectedDocumentId) {
      return;
    }

    await collectMutation.mutateAsync({
      documentId: selectedDocumentId,
      input,
    });
  }

  function closeCreateInvoice() {
    setIsCreateInvoiceOpen(false);
    if (saleForInvoice) {
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("sale");
        return next;
      }, { replace: true });
    }
  }

  async function handleCreateInvoice(input: CreateBillingInvoiceInput) {
    const createdDocument = await createInvoiceMutation.mutateAsync(input);

    closeCreateInvoice();
    setSelectedDocumentId(createdDocument.id);
  }

  return (
    <div className={styles.page}>
      <section className={`${styles.hero} ${workspaceVisual.hero}`}>
        <div className={styles.heroCopy}>
          <h1 className={styles.title}><WorkspaceBusinessTitle>{documentType === "ELECTRONIC_INVOICE" ? (isEnglish ? "Electronic invoicing" : "Facturación electrónica") : copy.pageTitle}</WorkspaceBusinessTitle></h1>
          <p className={styles.description}>{copy.pageDescription}</p>
        </div>

        <div className={styles.heroActions}>
          <button
            className={`${retailStyles.buttonOutline} ${styles.configurationButton}`}
            type="button"
            onClick={() => navigate("/settings?tab=billing")}
          >
            <FileCog />
            {copy.configureButton}
          </button>
          <button
            className={`${retailStyles.buttonOutline} ${styles.exportButton}`}
            disabled={isExportingReport}
            type="button"
            onClick={() => void handleDownloadReport()}
          >
            <Download />
            {isExportingReport ? (isEnglish ? "Preparing Excel…" : "Preparando Excel…") : copy.exportButton}
          </button>
          {canCreateInvoice ? (<button
            className={`${retailStyles.buttonDark} ${styles.invoiceButton}`}
            type="button"
            onClick={() => setIsCreateInvoiceOpen(true)}
          >
            <ReceiptText />
            {copy.createButton}
          </button>) : null}
        </div>
      </section>

      <div>
        <div className={styles.billingWork}>
          <section className={styles.billingInsights} aria-labelledby="billing-summary-heading">
            <section className={styles.billingRollup}>
              <h2 id="billing-summary-heading">{isEnglish ? "Billing summary" : "Resumen de facturación"}</h2>
              {showDocuments ? <div className={styles.metricsGrid}>
                <MetricCard
                  density="compact"
                  hint={copy.totalBilledHint}
                  label={copy.totalBilled}
                  value={formatBillingCurrency(totalBilled, languageCode)}
                />
                <MetricCard
                  density="compact"
                  hint={copy.totalPaidHint}
                  label={copy.totalPaid}
                  tone="success"
                  value={formatBillingCurrency(totalPaid, languageCode)}
                />
                <MetricCard
                  density="compact"
                  hint={copy.totalPendingHint}
                  label={copy.totalPending}
                  tone={totalPending > 0 ? "accent" : "default"}
                  value={formatBillingCurrency(totalPending, languageCode)}
                />
                <MetricCard
                  density="compact"
                  hint={copy.overdueCountHint}
                  label={copy.overdueCount}
                  tone={overdueCount > 0 ? "alert" : "default"}
                  value={overdueCount.toString()}
                />
              </div> : (
                <p className={styles.stateCopy}>
                  {billingQuery.isFetching ? loadingDocuments : isEnglish ? "Billing totals unavailable." : "Totales de facturación no disponibles."}
                </p>
              )}
            </section>
            <section className={styles.billingRollup}>
              <h2>{copy.configureButton}</h2>
              {configuration ? <dl
                aria-label={isEnglish ? "Fiscal configuration summary" : "Resumen de configuración fiscal"}
                className={styles.configurationStrip}
              >
                <div className={styles.configurationCard}>
                  <dt className={styles.configurationLabel}>{copy.summaryTaxId}</dt>
                  <dd className={styles.configurationValue}>
                    {configuration?.taxId ?? "—"}
                  </dd>
                </div>
                <div className={styles.configurationCard} data-missing={!configuration?.resolution}>
                  <dt className={styles.configurationLabel}><FileCog aria-hidden="true" /> {copy.summaryResolution}</dt>
                  <dd className={styles.configurationValue}>
                    {configuration?.resolution?.resolution ?? copy.summaryMissingResolution}
                  </dd>
                </div>
                <div className={styles.configurationCard}>
                  <dt className={styles.configurationLabel}>{copy.summaryPrefix}</dt>
                  <dd className={styles.configurationValue}>
                    {configuration?.resolution?.prefix ?? "—"}
                  </dd>
                </div>
                <div className={styles.configurationCard}>
                  <dt className={styles.configurationLabel}>{copy.summaryCurrentNumber}</dt>
                  <dd className={styles.configurationValue}>
                    {configuration?.resolution?.currentNumber ?? "—"}
                  </dd>
                </div>
              </dl> : (
                <p className={styles.stateCopy}>
                  {billingConfigurationQuery.isFetching
                    ? (isEnglish ? "Loading fiscal configuration…" : "Cargando configuración fiscal…")
                    : (isEnglish ? "Fiscal configuration unavailable." : "Configuración fiscal no disponible.")}
                </p>
              )}
            </section>
          </section>
          <div className={styles.billingDocuments}>
            <div className={`${retailStyles.filtersRow} ${styles.filtersRow}`}>
              <label className={`${retailStyles.searchField} ${styles.searchField}`}>
                <input
                  className={retailStyles.input}
                  aria-label={copy.searchPlaceholder}
                  placeholder={copy.searchPlaceholder}
                  type="search"
                  value={searchValue}
                  onChange={(event) => setSearchValue(event.target.value)}
                />
              </label>

              <label className={`${retailStyles.selectField} ${styles.selectField}`}>
                <SearchableSelect
                  aria-label={isEnglish ? "Customer" : "Cliente"}
                  className={retailStyles.select}
                  value={selectedCustomerId}
                  onChange={(event) => setSelectedCustomerId(event.target.value)}
                >
                  <option value="">{copy.allCustomers}</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </SearchableSelect>
              </label>

              <label className={`${retailStyles.selectField} ${styles.selectField}`}>
                <SearchableSelect
                  aria-label={isEnglish ? "Payment status" : "Estado de pago"}
                  className={retailStyles.select}
                  value={selectedStatus}
                  onChange={(event) =>
                    setSelectedStatus(event.target.value as BillingDocumentStatusFilter)
                  }
                >
                  <option value="ALL">{copy.allStatuses}</option>
                  <option value="PAID">
                    {getBillingStatusLabel("PAID", languageCode)}
                  </option>
                  <option value="PARTIAL">
                    {getBillingStatusLabel("PARTIAL", languageCode)}
                  </option>
                  <option value="PENDING">
                    {getBillingStatusLabel("PENDING", languageCode)}
                  </option>
                  <option value="OVERDUE">
                    {getBillingStatusLabel("OVERDUE", languageCode)}
                  </option>
                  <option value="CANCELLED">
                    {getBillingStatusLabel("CANCELLED", languageCode)}
                  </option>
                </SearchableSelect>
              </label>

              <label className={`${retailStyles.selectField} ${styles.selectField}`}>
                <SearchableSelect
                  aria-label={isEnglish ? "Document type" : "Tipo de documento"}
                  className={retailStyles.select}
                  value={documentType}
                  onChange={(event) => setDocumentType(event.target.value as BillingInvoiceType | "")}
                >
                  <option value="">{isEnglish ? "All document types" : "Todos los documentos"}</option>
                  {(["ELECTRONIC_INVOICE", "POS_DOCUMENT", "SIMPLE_RECEIPT"] as const).map((type) => (
                    <option key={type} value={type}>{getBillingInvoiceTypeLabel(type, languageCode)}</option>
                  ))}
                </SearchableSelect>
              </label>

              <label className={`${retailStyles.selectField} ${styles.selectField}`}>
                <SearchableSelect
                  aria-label={isEnglish ? "Fiscal status" : "Estado fiscal"}
                  className={retailStyles.select}
                  value={fiscalStatus}
                  onChange={(event) => setFiscalStatus(event.target.value as BillingInvoiceStatus | "")}
                >
                  <option value="">{isEnglish ? "All fiscal statuses" : "Todos los estados fiscales"}</option>
                  {(["DRAFT", "PENDING", "SENT", "APPROVED", "REJECTED", "CANCELLED"] as const).map((status) => (
                    <option key={status} value={status}>{getBillingInvoiceStatusLabel(status, languageCode)}</option>
                  ))}
                </SearchableSelect>
              </label>

              <label className={`${retailStyles.dateField} ${styles.dateField}`}>
                <input
                  aria-label={isEnglish ? "From" : "Desde"}
                  className={retailStyles.input}
                  type="date"
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                />
              </label>

              <label className={`${retailStyles.dateField} ${styles.dateField}`}>
                <input
                  aria-label={isEnglish ? "To" : "Hasta"}
                  className={retailStyles.input}
                  type="date"
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                />
              </label>
            </div>

            {reportError && <p className={styles.errorBanner} role="alert">{reportError}</p>}
            {failedSupportingQueries.length > 0 ? (
              <div className={styles.supportingError}>
                <span role="alert">
                  {isEnglish ? "Some billing information could not be loaded." : "No pudimos cargar algunos datos de facturación."}
                </span>
                <AppButton
                  size="sm"
                  variant="secondary"
                  onClick={() => void Promise.all(failedSupportingQueries.map((query) => query.refetch()))}
                >
                  {isEnglish ? "Retry additional data" : "Reintentar datos adicionales"}
                </AppButton>
              </div>
            ) : null}

            <section className={styles.tableSection}>
              <div className={retailStyles.tableCard}>
                <div className={retailStyles.tableHeader}>
                  <h3 className={retailStyles.tableTitle}>{copy.tableTitle}</h3>
                </div>

                {billingQuery.isFetching ? (
                  <div role="status" className={styles.historyFeedback}>
                    {showDocuments ? (isEnglish ? "Updating billing documents…" : "Actualizando comprobantes…")
                      : <AsyncStateBlock title={loadingDocuments} tone="loading" variant="inline" />}
                  </div>
                ) : billingQuery.isError ? (
                  <div className={styles.historyFeedback}>
                    <div role="alert">
                      <AsyncStateBlock
                        title={copy.loadError}
                        description={showDocuments
                          ? (isEnglish ? "Showing the last result for these filters." : "Mostramos la última consulta para estos filtros.")
                          : undefined}
                        tone="error"
                        variant="inline"
                      />
                    </div>
                    <AppButton variant="secondary" onClick={() => void billingQuery.refetch()}>{retryLabel}</AppButton>
                  </div>
                ) : null}

                {showDocuments ? <div className={retailStyles.tableScroller}>
                  <table className={`${retailStyles.table} ${styles.documentsTable}`} aria-busy={billingQuery.isFetching}>
                    <thead>
                      <tr>
                        <th scope="col">{copy.columns.document}</th>
                        <th scope="col">{copy.columns.invoiceType}</th>
                        <th scope="col">{copy.columns.invoiceStatus}</th>
                        <th scope="col">{copy.columns.customer}</th>
                        <th scope="col">{paymentMethodLabel}</th>
                        <th scope="col">{copy.columns.total}</th>
                        <th scope="col">{copy.columns.balance}</th>
                        <th scope="col">{copy.columns.status}</th>
                        <th scope="col">{copy.columns.createdAt}</th>
                        <th scope="col">{copy.columns.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {documents.length > 0 ? (
                        documents.map((document) => (
                          <tr key={document.id}>
                            <td data-label={copy.columns.document}>
                              <div className={styles.documentCell}>
                                <span className={styles.documentNumber}>
                                  {document.documentNumber}
                                </span>
                                <span className={styles.documentMeta}>
                                  {document.saleNumber ?? copy.manualSale}
                                </span>
                              </div>
                            </td>
                            <td data-label={copy.columns.invoiceType}>
                              {getBillingInvoiceTypeLabel(document.type, languageCode)}
                            </td>
                            <td data-label={copy.columns.invoiceStatus}>
                              <span
                                className={`${styles.statusPill} ${getInvoiceStatusClassName(
                                  document.invoiceStatus,
                                )}`}
                              >
                                {document.isExternalElectronicInvoice
                                  ? (languageCode === "en" ? "Linked" : "Vinculada")
                                  : getBillingInvoiceStatusLabel(document.invoiceStatus, languageCode)}
                              </span>
                            </td>
                            <td data-label={copy.columns.customer}>{document.customer?.name ?? copy.noCustomer}</td>
                            <td data-label={paymentMethodLabel}>
                              {document.paymentMethods.map((method) => getBillingPaymentMethodLabel(method, languageCode)).join(", ") || "—"}
                            </td>
                            <td data-label={copy.columns.total}>
                              <div className={styles.amountCell}>
                                <strong>
                                  {formatBillingCurrency(document.netTotal, languageCode)}
                                </strong>
                                {document.creditTotal > 0 ? (
                                  <span>
                                    {copy.creditTotalLabel}: -
                                    {formatBillingCurrency(
                                      document.creditTotal,
                                      languageCode,
                                    )}
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td data-label={copy.columns.balance}>
                              {formatBillingCurrency(document.balance, languageCode)}
                            </td>
                            <td data-label={copy.columns.status}>
                              <span
                                className={`${styles.statusPill} ${getPaymentStatusClassName(
                                  document.paymentStatus,
                                )}`}
                              >
                                {getBillingStatusLabel(
                                  document.paymentStatus,
                                  languageCode,
                                )}
                              </span>
                            </td>
                            <td data-label={copy.columns.createdAt}>
                              {formatBillingDateTime(
                                document.issuedAt ?? document.createdAt,
                                languageCode,
                              )}
                            </td>
                            <td data-label={copy.columns.actions}>
                              <button
                                className={styles.actionButton}
                                type="button"
                                onClick={() => setSelectedDocumentId(document.id)}
                              >
                                {copy.viewDetail}
                              </button>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={10}>
                            <RetailEmptyState
                              icon={<ReceiptText aria-hidden="true" />}
                              description={copy.emptyDescription}
                              title={copy.emptyTitle}
                            />
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div> : null}
              </div>
            </section>
          </div>
        </div>
      </div>

      <CreateBillingInvoiceDrawer
        key={saleForInvoice || "create-invoice"}
        initialSaleSearch={saleForInvoice}
        canIssueWithAlanube={canManageAlegra && alanubeConfiguration.data?.issuanceEnabled === true}
        canIssueWithAlegra={canManageAlegra && alegraConfiguration.data?.issuanceEnabled === true}
        isOpen={canCreateInvoice && (isCreateInvoiceOpen || Boolean(saleForInvoice))}
        isSubmitting={createInvoiceMutation.isPending}
        languageCode={languageCode}
        onClose={closeCreateInvoice}
        onSubmit={handleCreateInvoice}
      />

      <BillingDocumentDrawer
        alegraIssuanceEnabled={canManageAlegra && alegraConfiguration.data?.issuanceEnabled === true}
        activeCashRegisterId={currentCashRegister?.id}
        document={detailQuery.data ?? null}
        isLoading={detailQuery.isLoading}
        isOpen={selectedDocumentId !== null}
        isSubmitting={collectMutation.isPending || receiptMutation.isPending}
        languageCode={languageCode}
        onClose={() => {
          setSelectedDocumentId(null);
          if (linkedInvoiceId) {
            setParams((current) => {
              const next = new URLSearchParams(current);
              next.delete("invoice");
              return next;
            }, { replace: true });
          }
        }}
        onCollectPayment={handleCollectPayment}
        onDownloadReceipt={() =>
          selectedDocumentId
            ? handleDownloadReceipt(selectedDocumentId)
            : Promise.resolve()
        }
        onDownloadCreditNote={handleDownloadCreditNote}
        onPrintReceipt={() =>
          selectedDocumentId
            ? handlePrintReceipt(selectedDocumentId)
            : Promise.resolve()
        }
      />
    </div>
  );
}
