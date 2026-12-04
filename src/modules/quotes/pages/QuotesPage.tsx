import { FileText } from "lucide-react";
import { WorkspaceBusinessTitle } from "@/shared/components/retail/WorkspaceBusinessTitle";
import workspaceVisual from "@/shared/components/retail/WorkspaceVisual.module.css";
import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { Eye, Plus } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ConvertQuotationDrawer } from "@/modules/quotes/components/ConvertQuotationDrawer";
import { QuotationCreatedDrawer } from "@/modules/quotes/components/QuotationCreatedDrawer";
import { QuotationDetailDrawer } from "@/modules/quotes/components/QuotationDetailDrawer";
import {
  getQuotesCopy,
  getQuotationStatusLabel,
} from "@/modules/quotes/i18n/quotes-copy";
import {
  useConvertQuotationMutation,
  useDeleteQuotationMutation,
  useDownloadQuotationDocumentMutation,
  useQuotationDetailQuery,
  useQuotationsQuery,
  useSendQuotationMutation,
} from "@/modules/quotes/hooks/use-quotations-query";
import type {
  ConvertQuotationToSaleInput,
  QuotationDetail,
  QuotationStatusFilter,
} from "@/modules/quotes/types/quotation";
import {
  buildPublicQuotationUrl,
  buildQuotationWhatsappMessage,
  formatQuotationCurrency,
  formatQuotationDateTime,
  getQuotationConceptLabel,
} from "@/modules/quotes/utils/quotation-utils";
import { useCurrentCashRegisterQuery } from "@/modules/cash-register/hooks/use-cash-register-query";
import { useCustomersQuery } from "@/modules/customers/hooks/use-customers-query";
import { routePaths } from "@/routes/route-paths";
import { RetailEmptyState } from "@/shared/components/retail/RetailEmptyState";
import { AppButton } from "@/shared/components/ui/AppButton";
import retailStyles from "@/shared/components/retail/RetailUI.module.css";
import { useConfirmDialog } from "@/shared/hooks/use-confirm-dialog";
import { useAppTranslation } from "@/shared/i18n/use-app-translation";
import { downloadBlobFile } from "@/shared/utils/download-blob-file";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./QuotesPage.module.css";

const statusFilters: QuotationStatusFilter[] = [
  "ALL",
  "DRAFT",
  "SENT",
  "ACCEPTED",
  "REJECTED",
  "EXPIRED",
  "CONVERTED",
  "CANCELLED",
];

type QuotesLocationState = {
  createdQuotationId?: string;
};

function getStatusClassName(status: QuotationStatusFilter) {
  if (status === "ACCEPTED" || status === "CONVERTED") {
    return styles.statusSuccess;
  }

  if (status === "SENT") {
    return styles.statusInfo;
  }

  if (status === "REJECTED" || status === "CANCELLED") {
    return styles.statusDanger;
  }

  if (status === "EXPIRED") {
    return styles.statusMuted;
  }

  return styles.statusDraft;
}

export function QuotesPage() {
  const { languageCode } = useAppTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const copy = getQuotesCopy(languageCode);
  const [searchValue, setSearchValue] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [selectedStatus, setSelectedStatus] =
    useState<QuotationStatusFilter>("ALL");
  const [selectedQuotationId, setSelectedQuotationId] = useState<string | null>(
    null,
  );
  const [createdQuotationId, setCreatedQuotationId] = useState<string | null>(
    null,
  );
  const [isConvertOpen, setIsConvertOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const deferredSearchValue = useDeferredValue(searchValue.trim());
  const filters = useMemo(
    () => ({
      search: deferredSearchValue || undefined,
      customerId: selectedCustomerId || undefined,
      status: selectedStatus,
    }),
    [deferredSearchValue, selectedCustomerId, selectedStatus],
  );
  const quotationsQuery = useQuotationsQuery(filters);
  const detailQuery = useQuotationDetailQuery(selectedQuotationId);
  const createdDetailQuery = useQuotationDetailQuery(createdQuotationId);
  const customersQuery = useCustomersQuery();
  const currentCashRegisterQuery = useCurrentCashRegisterQuery();
  const deleteMutation = useDeleteQuotationMutation();
  const sendMutation = useSendQuotationMutation();
  const convertMutation = useConvertQuotationMutation();
  const downloadMutation = useDownloadQuotationDocumentMutation();
  const { confirm, confirmationDialog } = useConfirmDialog();
  const quotations = quotationsQuery.data ?? [];
  const customers = customersQuery.data ?? [];
  const selectedQuotation = detailQuery.data ?? null;
  const createdQuotation = createdDetailQuery.data ?? null;
  const currentCashRegister = currentCashRegisterQuery.data ?? null;
  const isWorking =
    deleteMutation.isPending ||
    sendMutation.isPending ||
    convertMutation.isPending ||
    downloadMutation.isPending;
  const hasLoadError =
    quotationsQuery.isError ||
    customersQuery.isError ||
    currentCashRegisterQuery.isError;
  const loadError =
    quotationsQuery.error ??
    customersQuery.error ??
    currentCashRegisterQuery.error;

  useEffect(() => {
    const locationState = location.state as QuotesLocationState | null;

    if (!locationState?.createdQuotationId) {
      return;
    }

    setActionError(null);
    setSelectedQuotationId(null);
    setIsConvertOpen(false);
    setCreatedQuotationId(locationState.createdQuotationId);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate]);

  function clearActionError() {
    setActionError(null);
  }

  function openCreatePage() {
    clearActionError();
    navigate(routePaths.quoteNew);
  }

  function closeCreatedDrawer() {
    setCreatedQuotationId(null);
  }

  async function handleDeleteQuotation() {
    if (!selectedQuotation) {
      return;
    }

    const confirmed = await confirm({
      title: languageCode === "en" ? "Delete quote" : "Eliminar cotización",
      description:
        languageCode === "en"
          ? "Delete this quote permanently? This action cannot be undone."
          : "¿Eliminar esta cotización de forma permanente? Esta acción no se puede deshacer.",
      confirmLabel: languageCode === "en" ? "Delete" : "Eliminar",
      cancelLabel: languageCode === "en" ? "Cancel" : "Cancelar",
      tone: "danger",
    });

    if (!confirmed) {
      return;
    }

    try {
      clearActionError();
      await deleteMutation.mutateAsync(selectedQuotation.id);
      setSelectedQuotationId(null);
    } catch (error) {
      setActionError(getErrorMessage(error, copy.actionError));
    }
  }

  async function handleDownloadQuotation() {
    if (!selectedQuotation) {
      return;
    }

    try {
      clearActionError();
      const { blob, filename } = await downloadMutation.mutateAsync(
        selectedQuotation.id,
      );

      downloadBlobFile(
        blob,
        filename ?? `${selectedQuotation.fullNumber.toLowerCase()}.pdf`,
      );
    } catch (error) {
      setActionError(getErrorMessage(error, copy.actionError));
    }
  }

  async function shareQuotation(quotation: QuotationDetail) {
    try {
      clearActionError();
      const quotationForShare =
        quotation.status === "DRAFT" || !quotation.publicToken
          ? await sendMutation.mutateAsync(quotation.id)
          : quotation;
      const publicUrl = quotationForShare.publicToken
        ? buildPublicQuotationUrl(quotationForShare.publicToken)
        : null;
      const text = buildQuotationWhatsappMessage(
        quotationForShare,
        languageCode,
        publicUrl,
      );
      const customerPhone = quotationForShare.customer?.phone?.replace(
        /\D/g,
        "",
      );
      const whatsappUrl = customerPhone
        ? `https://wa.me/${customerPhone}?text=${encodeURIComponent(text)}`
        : `https://wa.me/?text=${encodeURIComponent(text)}`;

      window.open(whatsappUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      setActionError(getErrorMessage(error, copy.actionError));
    }
  }

  async function printQuotationDocument(quotation: QuotationDetail) {
    const printWindow = window.open(
      "",
      "_blank",
      "width=840,height=960",
    );

    if (!printWindow) {
      setActionError(
        languageCode === "en"
          ? "Allow pop-ups to print the quote."
          : "Permite las ventanas emergentes para imprimir la cotización.",
      );
      return;
    }

    printWindow.opener = null;

    printWindow.document.write(
      `<p style="font:16px Arial;padding:32px">${
        languageCode === "en"
          ? "Preparing quote..."
          : "Preparando cotización..."
      }</p>`,
    );
    printWindow.document.close();

    try {
      clearActionError();
      const { blob } = await downloadMutation.mutateAsync(quotation.id);
      const printableUrl = URL.createObjectURL(blob);
      const printableFrame = printWindow.document.createElement("iframe");

      printWindow.document.body.innerHTML = "";
      printWindow.document.body.style.margin = "0";
      printableFrame.title = quotation.fullNumber;
      printableFrame.src = printableUrl;
      printableFrame.style.width = "100vw";
      printableFrame.style.height = "100vh";
      printableFrame.style.border = "0";
      printableFrame.addEventListener(
        "load",
        () => {
          window.setTimeout(() => {
            printableFrame.contentWindow?.focus();
            printableFrame.contentWindow?.print();
          }, 250);
        },
        { once: true },
      );
      printWindow.document.body.appendChild(printableFrame);

      window.setTimeout(() => URL.revokeObjectURL(printableUrl), 60_000);
    } catch (error) {
      printWindow.close();
      setActionError(getErrorMessage(error, copy.actionError));
    }
  }

  async function handlePrintQuotation() {
    if (!selectedQuotation) {
      return;
    }

    await printQuotationDocument(selectedQuotation);
  }

  async function handlePrintCreatedQuotation() {
    if (!createdQuotation) {
      return;
    }

    await printQuotationDocument(createdQuotation);
  }

  async function handleDownloadCreatedQuotation() {
    if (!createdQuotation) {
      return;
    }

    try {
      clearActionError();
      const { blob, filename } = await downloadMutation.mutateAsync(
        createdQuotation.id,
      );

      downloadBlobFile(
        blob,
        filename ?? `${createdQuotation.fullNumber.toLowerCase()}.pdf`,
      );
    } catch (error) {
      setActionError(getErrorMessage(error, copy.actionError));
    }
  }

  async function handleShareCreatedQuotation() {
    if (!createdQuotation) {
      return;
    }

    await shareQuotation(createdQuotation);
  }

  async function handleConvertQuotation(input: ConvertQuotationToSaleInput) {
    if (!selectedQuotation) {
      return;
    }

    try {
      clearActionError();
      const convertedQuotation = await convertMutation.mutateAsync({
        quotationId: selectedQuotation.id,
        input,
      });

      setSelectedQuotationId(convertedQuotation.id);
      setIsConvertOpen(false);
    } catch (error) {
      setActionError(getErrorMessage(error, copy.actionError));
      throw error;
    }
  }

  return (
    <>
      {confirmationDialog}
      <div className={styles.page}>
        <section className={`${styles.hero} ${workspaceVisual.hero}`}>
          <div className={styles.heroCopy}>
            <h1 className={styles.title}><WorkspaceBusinessTitle>{copy.pageTitle}</WorkspaceBusinessTitle></h1>
            <p className={styles.description}>{copy.pageDescription}</p>
          </div>

          <div className={styles.heroActions}>
            <AppButton
              startIcon={<Plus size={18} strokeWidth={2.5} />}
              type="button"
              onClick={openCreatePage}
            >
              {copy.createButton}
            </AppButton>
          </div>
        </section>

        {hasLoadError ? (
          <div className={styles.errorBanner}>
            {getErrorMessage(loadError, copy.actionError)}
          </div>
        ) : null}

        {actionError && !selectedQuotationId ? (
          <div className={styles.errorBanner} role="alert">{actionError}</div>
        ) : null}

        <div className={`${retailStyles.filtersRow} ${styles.filtersRow}`}>
          <label
            className={`${retailStyles.searchField} ${styles.searchField}`}
          >
            <input
              className={retailStyles.input}
              aria-label={copy.searchPlaceholder}
              placeholder={copy.searchPlaceholder}
              type="search"
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
            />
          </label>

          <label
            className={`${retailStyles.selectField} ${styles.selectField}`}
          >
            <SearchableSelect
              aria-label={languageCode === "en" ? "Customer" : "Cliente"}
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

          <label
            className={`${retailStyles.selectField} ${styles.selectField}`}
          >
            <SearchableSelect
              aria-label={languageCode === "en" ? "Quotation status" : "Estado de la cotización"}
              className={retailStyles.select}
              value={selectedStatus}
              onChange={(event) =>
                setSelectedStatus(event.target.value as QuotationStatusFilter)
              }
            >
              {statusFilters.map((status) => (
                <option key={status} value={status}>
                  {status === "ALL"
                    ? copy.allStatuses
                    : getQuotationStatusLabel(status, languageCode)}
                </option>
              ))}
            </SearchableSelect>
          </label>
        </div>

        <section className={retailStyles.tableCard}>
          {quotationsQuery.isPending ? (
            <p className={styles.loadingCell} role="status">{copy.loadingList}</p>
          ) : quotations.length === 0 ? (
            <RetailEmptyState
              icon={<FileText aria-hidden="true" />}
              description={copy.emptyDescription}
              title={copy.emptyTitle}
              action={<AppButton startIcon={<Plus aria-hidden="true" />} onClick={openCreatePage}>{copy.createButton}</AppButton>}
            />
          ) : (
            <div className={retailStyles.tableScroller}>
              <table aria-label={copy.pageTitle} className={`${retailStyles.table} ${styles.quotesTable}`} role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">{copy.columns.customer}</th>
                    <th role="columnheader" scope="col">{copy.columns.phone}</th>
                    <th role="columnheader" scope="col">{copy.columns.concept}</th>
                    <th role="columnheader" scope="col">{copy.columns.status}</th>
                    <th role="columnheader" scope="col">{copy.columns.total}</th>
                    <th role="columnheader" scope="col">{copy.columns.actions}</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {quotations.map((quotation) => (
                    <tr key={quotation.id} role="row">
                      <td data-label={copy.columns.customer} role="cell">
                        <div className={styles.customerCell}>
                          <strong>
                            {quotation.customer?.name ?? copy.noCustomer}
                          </strong>
                          <span>{quotation.fullNumber}</span>
                        </div>
                      </td>
                      <td data-label={copy.columns.phone} role="cell">{quotation.customer?.phone ?? copy.noPhone}</td>
                      <td data-label={copy.columns.concept} role="cell">
                        {getQuotationConceptLabel(quotation, languageCode) ??
                          copy.conceptFallback}
                      </td>
                      <td data-label={copy.columns.status} role="cell">
                        <span
                          className={`${styles.statusPill} ${getStatusClassName(
                            quotation.status,
                          )}`}
                        >
                          {getQuotationStatusLabel(
                            quotation.status,
                            languageCode,
                          )}
                        </span>
                      </td>
                      <td data-label={copy.columns.total} role="cell">
                        <div className={styles.totalCell}>
                          <strong>
                            {formatQuotationCurrency(
                              quotation.total,
                              languageCode,
                            )}
                          </strong>
                          <span>
                            {formatQuotationDateTime(
                              quotation.createdAt,
                              languageCode,
                            )}
                          </span>
                        </div>
                      </td>
                      <td data-label={copy.columns.actions} role="cell">
                        <AppButton
                          size="sm"
                          startIcon={<Eye size={16} strokeWidth={2.4} />}
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            clearActionError();
                            setSelectedQuotationId(quotation.id);
                          }}
                        >
                          {copy.view}
                        </AppButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <QuotationCreatedDrawer
          isLoading={createdDetailQuery.isPending}
          isOpen={createdQuotationId !== null}
          isWorking={isWorking}
          languageCode={languageCode}
          quotation={createdQuotation}
          onClose={closeCreatedDrawer}
          onDownload={() => void handleDownloadCreatedQuotation()}
          onPrint={() => void handlePrintCreatedQuotation()}
          onShare={() => void handleShareCreatedQuotation()}
        />

        <QuotationDetailDrawer
          errorMessage={detailQuery.isError ? getErrorMessage(detailQuery.error, copy.detailMissing) : actionError}
          onRetry={() => void detailQuery.refetch()}
          isLoading={detailQuery.isPending}
          isOpen={selectedQuotationId !== null}
          isWorking={isWorking}
          languageCode={languageCode}
          quotation={selectedQuotation}
          onClose={() => {
            clearActionError();
            setSelectedQuotationId(null);
            setIsConvertOpen(false);
          }}
          onConvert={() => {
            clearActionError();
            setIsConvertOpen(true);
          }}
          onDelete={handleDeleteQuotation}
          onDownload={handleDownloadQuotation}
          onPrint={handlePrintQuotation}
        />

        <ConvertQuotationDrawer
          activeCashRegisterId={currentCashRegister?.id}
          customers={customers}
          isOpen={isConvertOpen}
          isSubmitting={convertMutation.isPending}
          languageCode={languageCode}
          quotation={selectedQuotation}
          onClose={() => {
            clearActionError();
            setIsConvertOpen(false);
          }}
          onSubmit={handleConvertQuotation}
        />
      </div>
    </>
  );
}
