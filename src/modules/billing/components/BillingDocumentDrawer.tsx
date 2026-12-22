import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, Download, LayoutGrid, PackageOpen, Printer, ReceiptText, WalletCards, ShieldCheck } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { DrawerTabPanel, DrawerTabs } from "@/shared/components/ui/DrawerTabs";
import { useForm } from "react-hook-form";
import { SideDrawer } from "@/shared/components/ui/SideDrawer";
import { getBillingCollectionFormSchema } from "@/modules/billing/schemas/billing-collection-form-schema";
import type { BillingCollectionFormValues } from "@/modules/billing/schemas/billing-collection-form-schema";
import type {
  BillingCollectionInput,
  BillingDocumentDetail,
} from "@/modules/billing/types/billing";
import {
  getBillingCopy,
  getBillingInvoiceStatusLabel,
  getBillingInvoiceTypeLabel,
  getBillingPaymentMethodLabel,
  getBillingStatusLabel,
} from "@/modules/billing/i18n/billing-copy";
import {
  formatBillingCurrency,
  formatBillingDate,
  formatBillingDateTime,
} from "@/modules/billing/utils/format-billing";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import { AppButton } from "@/shared/components/ui/AppButton";
import { resolveApiAssetUrl } from "@/shared/services/api-client";
import { AlanubeCreditNoteControls } from "./AlanubeCreditNoteControls";
import { AlanubeProductionInvoiceControls } from "./AlanubeProductionInvoiceControls";
import { AlegraInvoiceControls } from "./AlegraInvoiceControls";
import styles from "./BillingDocumentDrawer.module.css";

type BillingDocumentDrawerProps = {
  languageCode: AppLanguageCode;
  document: BillingDocumentDetail | null;
  isOpen: boolean;
  isLoading: boolean;
  isSubmitting: boolean;
  activeCashRegisterId?: string;
  alegraIssuanceEnabled?: boolean;
  onClose: () => void;
  onCollectPayment: (input: BillingCollectionInput) => Promise<void>;
  onDownloadReceipt: () => Promise<void>;
  onDownloadCreditNote: (returnId: string) => Promise<void>;
  onPrintReceipt: () => Promise<void>;
};

function getDefaultValues(
  document: BillingDocumentDetail | null,
): BillingCollectionFormValues {
  return {
    amount: document?.balance && document.balance > 0 ? document.balance : 0,
    method: "CASH",
    reference: "",
    notes: "",
  };
}

function normalizeOptionalText(value: string | undefined) {
  const trimmedValue = value?.trim();

  return trimmedValue ? trimmedValue : undefined;
}

function getPaymentStatusClassName(status: BillingDocumentDetail["paymentStatus"]) {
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

function getInvoiceStatusClassName(status: BillingDocumentDetail["invoiceStatus"]) {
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

export function BillingDocumentDrawer({
  languageCode,
  document,
  isOpen,
  isLoading,
  isSubmitting,
  activeCashRegisterId,
  alegraIssuanceEnabled,
  onClose,
  onCollectPayment,
  onDownloadReceipt,
  onDownloadCreditNote,
  onPrintReceipt,
}: BillingDocumentDrawerProps) {
  const copy = getBillingCopy(languageCode);
  const tabId = useId();
  const [activeTab, setActiveTab] = useState<"summary" | "items" | "payments" | "fiscal">("summary");
  useEffect(() => { setActiveTab("summary"); }, [document?.id, isOpen]);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setError,
    formState: { errors, isDirty },
  } = useForm<BillingCollectionFormValues>({
    resolver: zodResolver(getBillingCollectionFormSchema(languageCode)),
    defaultValues: getDefaultValues(document),
  });

  useEffect(() => {
    reset(getDefaultValues(document));
  }, [document, reset]);

  const selectedMethod = watch("method");
  const businessLogoUrl = resolveApiAssetUrl(document?.business.logoUrl);
  const isEnglish = languageCode === "en";
  const statusLabel = document?.dianStatus === "ACCEPTED_WITH_OBSERVATIONS"
    ? (isEnglish ? "Accepted with observations" : "Aceptada con observaciones")
    : document?.dianStatus === "ACCEPTED"
      ? (isEnglish ? "Accepted" : "Aceptada")
      : document?.dianStatus === "REJECTED"
        ? (isEnglish ? "Rejected" : "Rechazada")
        : document?.dianStatus ? getBillingInvoiceStatusLabel(document.invoiceStatus, languageCode) : copy.noDianStatus;

  const submitCollection = handleSubmit(async (values) => {
    try {
      await onCollectPayment({
        amount: values.amount,
        method: values.method,
        cashRegisterId: activeCashRegisterId,
        reference: normalizeOptionalText(values.reference),
        notes: normalizeOptionalText(values.notes),
      });
      reset(getDefaultValues(document));
    } catch (error) {
      setError("root", {
        message:
          error instanceof Error && error.message ? error.message : copy.paymentError,
      });
    }
  });

  return (
    <SideDrawer
      confirmClose={isDirty}
      isCloseDisabled={isSubmitting}
      scrollKey={activeTab}
      navigation={document && !isLoading ? <DrawerTabs id={tabId} label={isEnglish ? "Invoice sections" : "Secciones de la factura"} value={activeTab} onChange={setActiveTab} tabs={[
        { value: "summary", label: isEnglish ? "Overview" : "Resumen", icon: <LayoutGrid aria-hidden="true" /> },
        { value: "items", label: isEnglish ? "Products" : "Productos", icon: <PackageOpen aria-hidden="true" />, count: document.items.length },
        { value: "payments", label: isEnglish ? "Payments" : "Pagos", icon: <WalletCards aria-hidden="true" />, count: document.payments.length },
        { value: "fiscal", label: isEnglish ? "Fiscal" : "Fiscal", icon: <ShieldCheck aria-hidden="true" /> },
      ]} /> : undefined}
      headerStatus={document && <span className={`${styles.statusPill} ${getPaymentStatusClassName(document.paymentStatus)}`}>{getBillingStatusLabel(document.paymentStatus, languageCode)}</span>}
      footer={document && !isLoading && document.balance > 0 && document.paymentStatus !== "CANCELLED" && activeTab !== "payments" ? <AppButton fullWidth variant="success" startIcon={<WalletCards aria-hidden="true" />} onClick={() => setActiveTab("payments")}>{copy.collectTitle}</AppButton> : undefined}
      description={document ? `${getBillingInvoiceTypeLabel(document.type, languageCode)} · ${formatBillingDateTime(document.createdAt, languageCode)}` : undefined}
      isOpen={isOpen}
      title={document?.documentNumber ?? copy.drawerTitle}
      titleAccessory={<span className={styles.headerIcon}><ReceiptText size={22} aria-hidden="true" /></span>}
      closeLabel={isEnglish ? "Close" : "Cerrar"}
      panelClassName={styles.drawerPanel}
      bodyClassName={styles.drawerBody}
      onClose={onClose}
    >
      <div className={styles.documentFlow}>
        {isLoading ? (
          <p className={styles.emptyText}>{copy.loadingDocument}</p>
        ) : !document ? (
          <p className={styles.emptyText}>{copy.missingDocument}</p>
        ) : (
          <>
            <DrawerTabPanel id={tabId} tab="summary" activeTab={activeTab}>
            <section className={styles.hero} aria-label={copy.documentSummary}>
              <div className={styles.heroTop}>
                <div className={styles.heroAmount}>
                  <span>{document.creditTotal > 0 ? copy.netTotalLabel : copy.totalLabel}</span>
                  <strong>{formatBillingCurrency(document.creditTotal > 0 ? document.netTotal : document.total, languageCode)}</strong>
                </div>
              </div>
              <div className={styles.heroMetrics}>
                <div><span>{copy.paidLabel}</span><strong>{formatBillingCurrency(document.paidAmount, languageCode)}</strong></div>
                <div><span>{copy.balanceLabel}</span><strong>{formatBillingCurrency(document.balance, languageCode)}</strong></div>
                <div><span>{copy.columns.invoiceStatus}</span><span className={`${styles.statusPill} ${getInvoiceStatusClassName(document.invoiceStatus)}`}>
                  {document.isExternalElectronicInvoice ? (isEnglish ? "Linked" : "Vinculada") : getBillingInvoiceStatusLabel(document.invoiceStatus, languageCode)}
                </span></div>
              </div>
              {document.creditTotal > 0 && <div className={styles.heroCredits}>
                <span>{copy.originalTotalLabel} <strong>{formatBillingCurrency(document.total, languageCode)}</strong></span>
                <span>{copy.creditTotalLabel} <strong>−{formatBillingCurrency(document.creditTotal, languageCode)}</strong></span>
                <span className={styles.creditStatus}>{document.creditStatus === "FULL" ? copy.fullCredit : copy.partialCredit}</span>
              </div>}
            </section>
            {document.alanube ? (
              <AlanubeProductionInvoiceControls key={document.id} invoice={document} languageCode={languageCode} />
            ) : document.alegra ? (
              <AlegraInvoiceControls key={document.id} document={document} canIssue={alegraIssuanceEnabled === true} />
            ) : document.isExternalElectronicInvoice ? (
              <section className={styles.section}>
                <h4 className={styles.sectionTitle}>{languageCode === "en" ? "External electronic invoice" : "Factura electrónica externa"}</h4>
                <p>{languageCode === "en" ? "Check the original document and its validation with DIAN." : "Consulta el documento original y su validación en la DIAN."}</p>
                <div className={styles.actions}>
                  {document.cufe && (
                    <a href={`https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${encodeURIComponent(document.cufe)}`}
                      target="_blank" rel="noreferrer">
                      {languageCode === "en" ? "View in DIAN" : "Consultar en la DIAN"}
                    </a>
                  )}
                </div>
                {document.cufe && <p className={styles.externalCufe}>CUFE {document.cufe}</p>}
              </section>
            ) : (
              <div className={styles.actions}>
                <AppButton
                  startIcon={<Printer aria-hidden="true" size={17} />}
                  type="button"
                  variant="secondary"
                  onClick={() => void onPrintReceipt()}
                >
                  {copy.printReceipt}
                </AppButton>
                <AppButton
                  startIcon={<Download aria-hidden="true" size={17} />}
                  type="button"
                  onClick={() => void onDownloadReceipt()}
                >
                  {copy.downloadReceipt}
                </AppButton>
              </div>
            )}

            <section className={styles.partyCard}>
              <div className={styles.party}>
                <span>{copy.customerLabel}</span>
                <strong>{document.customer?.name ?? copy.noCustomer}</strong>
                {document.customer?.documentNumber && <small>{document.customer.documentNumber}</small>}
                {document.customer?.email && <small>{document.customer.email}</small>}
              </div>
              <div className={styles.party}>
                <span>{isEnglish ? "Issuer" : "Emisor"}</span>
                <strong>{document.business.legalName && document.business.legalName !== document.business.taxId ? document.business.legalName : document.business.businessName}</strong>
                <small>{copy.summaryTaxId} {document.business.taxId ?? "—"}</small>
                {businessLogoUrl && <img className={styles.businessLogo} src={businessLogoUrl} alt="" />}
              </div>
              <div className={styles.partyMeta}>
                <span>{copy.createdBy} <strong>{document.sellerName ?? copy.noSeller}</strong></span>
                {document.dueDate && <span>{copy.dueDate} <strong>{formatBillingDate(document.dueDate, languageCode)}</strong></span>}
              </div>
            </section>

            {document.note ? (
              <div className={styles.noteCard}>
                <h4 className={styles.sectionTitle}>{copy.receiptNote}</h4>
                <p className={styles.noteText}>{document.note}</p>
              </div>
            ) : null}

              {(document.alanube || document.creditNotes.length > 0) && <AppButton variant="secondary" startIcon={<ShieldCheck aria-hidden="true" />} onClick={() => setActiveTab("fiscal")}>{isEnglish ? "Fiscal information and credit notes" : "Información fiscal y notas crédito"}</AppButton>}
            </DrawerTabPanel>
            <DrawerTabPanel id={tabId} tab="items" activeTab={activeTab}>
            <section className={styles.sectionCard}>
              <h4 className={styles.sectionTitle}>{copy.detailItems}</h4>
              <div className={styles.tableCard}>
                <div className={styles.tableScroller}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>{copy.productLabel}</th>
                        <th>{copy.quantityLabel}</th>
                        <th>{copy.unitPriceLabel}</th>
                        <th>{copy.lineTotalLabel}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {document.items.length > 0 ? (
                        document.items.map((item) => (
                          <tr key={item.id}>
                            <td>{item.productName}</td>
                            <td>{item.quantity}</td>
                            <td>
                              {formatBillingCurrency(item.unitPrice, languageCode)}
                            </td>
                            <td>
                              {formatBillingCurrency(item.total, languageCode)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4}>{copy.manualSale}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className={styles.invoiceTotals}>
                <span>Subtotal <strong>{formatBillingCurrency(document.subtotal, languageCode)}</strong></span>
                {document.discountTotal > 0 && <span>{isEnglish ? "Discount" : "Descuento"} <strong>−{formatBillingCurrency(document.discountTotal, languageCode)}</strong></span>}
                {document.taxTotal > 0 && <span>{isEnglish ? "Taxes" : "Impuestos"} <strong>{formatBillingCurrency(document.taxTotal, languageCode)}</strong></span>}
                <span className={styles.invoiceTotal}>{copy.totalLabel} <strong>{formatBillingCurrency(document.total, languageCode)}</strong></span>
              </div>
            </section>

            </DrawerTabPanel>
            <DrawerTabPanel id={tabId} tab="payments" activeTab={activeTab}>
            <section className={styles.sectionCard}>
              <h4 className={styles.sectionTitle}>{copy.detailPayments}</h4>
              <div className={styles.tableCard}>
                <div className={styles.tableScroller}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>{copy.paymentTypeLabel}</th>
                        <th>{copy.collectMethod}</th>
                        <th>{copy.collectAmount}</th>
                        <th>{copy.dateLabel}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {document.payments.length > 0 ? (
                        document.payments.map((payment) => (
                          <tr key={payment.id}>
                            <td>
                              {payment.source === "SALE"
                                ? copy.paymentSourceSale
                                : copy.paymentSourceCollection}
                            </td>
                            <td>
                              {getBillingPaymentMethodLabel(
                                payment.method,
                                languageCode,
                              )}
                            </td>
                            <td>
                              {formatBillingCurrency(payment.amount, languageCode)}
                            </td>
                            <td>
                              {formatBillingDateTime(payment.createdAt, languageCode)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4}>{copy.noPayments}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {document.balance > 0 && document.paymentStatus !== "CANCELLED" ? (
              <section className={styles.section}>
                <h4 className={styles.sectionTitle}>{copy.collectTitle}</h4>
                <p className={styles.sectionDescription}>
                  {copy.collectDescription}
                </p>

                <form className={styles.form} noValidate onSubmit={submitCollection}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>{copy.collectAmount}</span>
                    <input
                      className={styles.input}
                      inputMode="decimal"
                      min="0.01"
                      step="0.01"
                      type="number"
                      {...register("amount")}
                    />
                    {errors.amount ? (
                      <p className={styles.errorMessage}>{errors.amount.message}</p>
                    ) : null}
                  </label>

                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>{copy.collectMethod}</span>
                    <SearchableSelect className={styles.select} {...register("method")}>
                      <option value="CASH">
                        {getBillingPaymentMethodLabel("CASH", languageCode)}
                      </option>
                      <option value="CARD">
                        {getBillingPaymentMethodLabel("CARD", languageCode)}
                      </option>
                      <option value="TRANSFER">
                        {getBillingPaymentMethodLabel("TRANSFER", languageCode)}
                      </option>
                      <option value="DIGITAL_WALLET">
                        {getBillingPaymentMethodLabel("DIGITAL_WALLET", languageCode)}
                      </option>
                      <option value="BANK_DEPOSIT">
                        {getBillingPaymentMethodLabel("BANK_DEPOSIT", languageCode)}
                      </option>
                      <option value="CREDIT">
                        {getBillingPaymentMethodLabel("CREDIT", languageCode)}
                      </option>
                      <option value="OTHER">
                        {getBillingPaymentMethodLabel("OTHER", languageCode)}
                      </option>
                    </SearchableSelect>
                  </label>

                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>{copy.collectReference}</span>
                    <input
                      className={styles.input}
                      type="text"
                      {...register("reference")}
                    />
                    {errors.reference ? (
                      <p className={styles.errorMessage}>
                        {errors.reference.message}
                      </p>
                    ) : null}
                  </label>

                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>{copy.collectNotes}</span>
                    <textarea className={styles.textarea} rows={3} {...register("notes")} />
                    {errors.notes ? (
                      <p className={styles.errorMessage}>{errors.notes.message}</p>
                    ) : null}
                  </label>

                  {selectedMethod === "CASH" && activeCashRegisterId ? (
                    <div className={styles.helperBanner}>
                      {copy.cashRegisterHelper}
                    </div>
                  ) : null}

                  {errors.root?.message ? (
                    <div className={styles.errorBanner}>{errors.root.message}</div>
                  ) : null}

                  <AppButton
                    disabled={isSubmitting}
                    isLoading={isSubmitting}
                    loadingLabel={copy.saving}
                    startIcon={<WalletCards aria-hidden="true" size={17} />}
                    type="submit"
                    variant="success"
                  >
                    {copy.collectButton}
                  </AppButton>
                </form>
              </section>
            ) : null}
            </DrawerTabPanel>
            <DrawerTabPanel id={tabId} tab="fiscal" activeTab={activeTab}>
            {document.alanube && document.invoiceStatus === "APPROVED" && document.cufe && (
              <AlanubeCreditNoteControls key={`credit-${document.id}`} invoice={document} languageCode={languageCode} />
            )}
            {!document.alanube && document.creditNotes.length > 0 ? (
              <section className={styles.section}>
                <div>
                  <h4 className={styles.sectionTitle}>{copy.creditNotesTitle}</h4>
                  <p className={styles.sectionDescription}>
                    {copy.creditNotesDescription}
                  </p>
                </div>
                <div className={styles.creditNoteList}>
                  {document.creditNotes.map((creditNote) => (
                    <article className={styles.creditNoteCard} key={creditNote.id}>
                      <div className={styles.creditNoteHeading}>
                        <div>
                          <strong>{creditNote.creditNumber}</strong>
                          <span>
                            {formatBillingDateTime(
                              creditNote.returnDate,
                              languageCode,
                            )}
                          </span>
                        </div>
                        <strong className={styles.creditAmount}>
                          -{formatBillingCurrency(creditNote.amount, languageCode)}
                        </strong>
                      </div>
                      <p className={styles.creditReason}>{creditNote.reason}</p>
                      <div className={styles.creditBreakdown}>
                        <span>
                          {copy.creditAppliedToBalance}: {formatBillingCurrency(
                            creditNote.balanceReduction,
                            languageCode,
                          )}
                        </span>
                        <span>
                          {copy.creditRefunded}: {formatBillingCurrency(
                            creditNote.refundAmount,
                            languageCode,
                          )}
                        </span>
                      </div>
                      <AppButton
                        disabled={isSubmitting}
                        size="sm"
                        startIcon={<ReceiptText aria-hidden="true" size={16} />}
                        type="button"
                        variant="secondary"
                        onClick={() => void onDownloadCreditNote(creditNote.id)}
                      >
                        {copy.downloadCreditNote}
                      </AppButton>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}

            <details className={styles.fiscalDetails}>
              <summary><span>{isEnglish ? "Fiscal information" : "Información fiscal"}</span><ChevronDown size={17} aria-hidden="true" /></summary>
              <dl className={styles.fiscalGrid}>
                <div><dt>{copy.summaryResolution}</dt><dd>{document.resolution?.resolution ?? copy.summaryMissingResolution}</dd></div>
                <div><dt>{copy.summaryPrefix}</dt><dd>{document.resolution?.prefix ?? "—"}</dd></div>
                <div><dt>{isEnglish ? "Next sequence number" : "Próximo consecutivo del negocio"}</dt><dd>{document.resolution?.currentNumber ?? "—"}</dd></div>
                <div><dt>{isEnglish ? "DIAN status" : "Estado DIAN"}</dt><dd>{statusLabel}</dd></div>
              </dl>
            </details>

            </DrawerTabPanel>

          </>
        )}
      </div>
    </SideDrawer>
  );
}
