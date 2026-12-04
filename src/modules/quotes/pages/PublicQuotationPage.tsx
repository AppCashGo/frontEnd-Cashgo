import { useState } from "react";
import { useParams } from "react-router-dom";
import { Download, FileText, Link2Off, LoaderCircle } from "lucide-react";
import {
  getQuotesCopy,
  getQuotationStatusLabel,
} from "@/modules/quotes/i18n/quotes-copy";
import {
  useAcceptPublicQuotationMutation,
  useDownloadPublicQuotationDocumentMutation,
  usePublicQuotationQuery,
  useRejectPublicQuotationMutation,
} from "@/modules/quotes/hooks/use-quotations-query";
import {
  formatQuotationCurrency,
  formatQuotationDate,
  formatQuotationDateTime,
} from "@/modules/quotes/utils/quotation-utils";
import { useAppTranslation } from "@/shared/i18n/use-app-translation";
import { ApiError, resolveApiAssetUrl } from "@/shared/services/api-client";
import { downloadBlobFile } from "@/shared/utils/download-blob-file";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./PublicQuotationPage.module.css";

export function PublicQuotationPage() {
  const { token } = useParams<{ token: string }>();
  const { languageCode } = useAppTranslation();
  const copy = getQuotesCopy(languageCode);
  const [actionError, setActionError] = useState<string | null>(null);
  const quotationQuery = usePublicQuotationQuery(token ?? null);
  const isMissing = quotationQuery.error instanceof ApiError && quotationQuery.error.status === 404;
  const isEnglish = languageCode === "en";
  const acceptMutation = useAcceptPublicQuotationMutation();
  const rejectMutation = useRejectPublicQuotationMutation();
  const downloadMutation = useDownloadPublicQuotationDocumentMutation();
  const quotation = quotationQuery.data ?? null;
  const businessLogoUrl = resolveApiAssetUrl(quotation?.business.logoUrl);
  const isWorking =
    acceptMutation.isPending ||
    rejectMutation.isPending ||
    downloadMutation.isPending;

  async function handleAccept() {
    if (!token) {
      return;
    }

    try {
      setActionError(null);
      await acceptMutation.mutateAsync(token);
    } catch (error) {
      setActionError(getErrorMessage(error, copy.publicResponseError));
    }
  }

  async function handleReject() {
    if (!token) {
      return;
    }

    try {
      setActionError(null);
      await rejectMutation.mutateAsync(token);
    } catch (error) {
      setActionError(getErrorMessage(error, copy.publicResponseError));
    }
  }

  async function handleDownload() {
    if (!token || !quotation) {
      return;
    }

    try {
      setActionError(null);
      const { blob, filename } = await downloadMutation.mutateAsync(token);

      downloadBlobFile(
        blob,
        filename ?? `${quotation.fullNumber.toLowerCase()}.pdf`,
      );
    } catch (error) {
      setActionError(getErrorMessage(error, copy.publicResponseError));
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        {quotationQuery.isPending ? (
          <div className={styles.emptyState} role="status">
            <LoaderCircle className={styles.spinner} aria-hidden="true" />
            <h1>{copy.publicLoading}</h1>
          </div>
        ) : !quotation ? (
          <div className={styles.emptyState}>
            <Link2Off aria-hidden="true" />
            <h1>{isMissing ? copy.publicMissing : isEnglish ? "We couldn’t load this quote." : "No pudimos cargar la cotización."}</h1>
            {isMissing ? (
              <p>{isEnglish ? "Ask the sender for a new link." : "Pide un enlace nuevo al negocio que te envió la cotización."}</p>
            ) : (
              <button className={styles.buttonSecondary} type="button" onClick={() => void quotationQuery.refetch()}>
                {isEnglish ? "Try again" : "Reintentar"}
              </button>
            )}
          </div>
        ) : (
          <>
            <header className={styles.header}>
              <div>
                <span className={styles.eyebrow}><FileText aria-hidden="true" />{copy.publicTitle}</span>
                <h1 className={styles.title}>{quotation.fullNumber}</h1>
                <p className={styles.subtitle}>{copy.publicSubtitle}</p>
              </div>
              <span className={styles.statusPill} data-status={quotation.status}>
                {getQuotationStatusLabel(quotation.status, languageCode)}
              </span>
            </header>

            {actionError ? (
              <div className={styles.errorBanner} role="alert">{actionError}</div>
            ) : null}

            {quotation.status === "ACCEPTED" ? (
              <div className={styles.successBanner} role="status">
                {copy.publicAcceptedMessage}
              </div>
            ) : null}
            {quotation.status === "REJECTED" ? (
              <div className={styles.mutedBanner} role="status">
                {copy.publicRejectedMessage}
              </div>
            ) : null}
            {quotation.isExpired ? (
              <div className={styles.warningBanner}>
                {copy.publicExpiredMessage}
              </div>
            ) : null}

            <section className={styles.metaGrid}>
              <div className={styles.metaCard}>
                <span>{copy.publicBusiness}</span>
                {businessLogoUrl ? (
                  <img
                    className={styles.businessLogo}
                    src={businessLogoUrl}
                    alt=""
                  />
                ) : null}
                <strong>{quotation.business.businessName}</strong>
                <small>
                  {quotation.business.email ?? quotation.business.phone ?? "—"}
                </small>
              </div>
              <div className={styles.metaCard}>
                <span>{copy.publicCustomer}</span>
                <strong>{quotation.customer?.name ?? copy.noCustomer}</strong>
                <small>
                  {quotation.customer?.email ??
                    quotation.customer?.phone ??
                    "—"}
                </small>
              </div>
              <div className={styles.metaCard}>
                <span>{copy.publicCreatedAt}</span>
                <strong>
                  {formatQuotationDateTime(quotation.createdAt, languageCode)}
                </strong>
              </div>
              <div className={styles.metaCard}>
                <span>{copy.publicValidity}</span>
                <strong>
                  {formatQuotationDate(quotation.validUntil, languageCode)}
                </strong>
              </div>
            </section>

            <section className={styles.tableSection}>
              <h2 className={styles.sectionTitle}>{copy.publicItems}</h2>
              <div className={styles.tableScroller}>
                <table aria-label={copy.publicItems} className={styles.table} role="table">
                  <thead role="rowgroup">
                    <tr role="row">
                      <th scope="col" role="columnheader">{copy.itemName}</th>
                      <th scope="col" role="columnheader">{copy.itemQuantity}</th>
                      <th scope="col" role="columnheader">{copy.itemUnitPrice}</th>
                      <th scope="col" role="columnheader">{copy.itemDiscount}</th>
                      <th scope="col" role="columnheader">{copy.itemTotal}</th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {quotation.items.map((item) => (
                      <tr key={item.id} role="row">
                        <td data-label={copy.itemName} role="cell">
                          <div className={styles.itemCell}>
                            <strong>{item.name}</strong>
                            {item.description ? (
                              <span>{item.description}</span>
                            ) : null}
                          </div>
                        </td>
                        <td data-label={copy.itemQuantity} role="cell">{item.quantity}</td>
                        <td data-label={copy.itemUnitPrice} role="cell">
                          {formatQuotationCurrency(
                            item.unitPrice,
                            languageCode,
                          )}
                        </td>
                        <td data-label={copy.itemDiscount} role="cell">
                          {formatQuotationCurrency(item.discount, languageCode)}
                        </td>
                        <td data-label={copy.itemTotal} role="cell">
                          {formatQuotationCurrency(item.total, languageCode)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={styles.summaryPanel}>
              <div>
                <span>{copy.subtotal}</span>
                <strong>
                  {formatQuotationCurrency(quotation.subtotal, languageCode)}
                </strong>
              </div>
              <div>
                <span>{copy.discountTotal}</span>
                <strong>
                  {formatQuotationCurrency(
                    quotation.discountTotal,
                    languageCode,
                  )}
                </strong>
              </div>
              <div>
                <span>{copy.taxesTotal}</span>
                <strong>
                  {formatQuotationCurrency(quotation.taxTotal, languageCode)}
                </strong>
              </div>
              <div className={styles.totalBlock}>
                <span>{copy.grandTotal}</span>
                <strong>
                  {formatQuotationCurrency(quotation.total, languageCode)}
                </strong>
              </div>
            </section>

            {(quotation.notes || quotation.terms) && (
              <section className={styles.notesGrid}>
                {quotation.notes ? (
                  <article className={styles.noteCard}>
                    <h3>{copy.detailNotes}</h3>
                    <p>{quotation.notes}</p>
                  </article>
                ) : null}
                {quotation.terms ? (
                  <article className={styles.noteCard}>
                    <h3>{copy.detailTerms}</h3>
                    <p>{quotation.terms}</p>
                  </article>
                ) : null}
              </section>
            )}

            <footer className={styles.footer}>
              <button
                className={styles.buttonSecondary}
                disabled={isWorking}
                type="button"
                onClick={() => void handleDownload()}
              >
                <Download aria-hidden="true" />
                {copy.publicDownload}
              </button>
              {quotation.canRespond ? (
                <div className={styles.footerActions}>
                  <button
                    className={styles.buttonDanger}
                    disabled={isWorking}
                    type="button"
                    onClick={() => void handleReject()}
                  >
                    {rejectMutation.isPending ? (isEnglish ? "Rejecting…" : "Rechazando…") : copy.publicReject}
                  </button>
                  <button
                    className={styles.buttonPrimary}
                    disabled={isWorking}
                    type="button"
                    onClick={() => void handleAccept()}
                  >
                    {acceptMutation.isPending ? (isEnglish ? "Accepting…" : "Aceptando…") : copy.publicAccept}
                  </button>
                </div>
              ) : null}
            </footer>
          </>
        )}
      </section>
    </main>
  );
}
