import { Link } from "react-router-dom";
import { useEffect, useId, useState } from "react";
import { DrawerTabs, DrawerTabPanel } from "@/shared/components/ui/DrawerTabs";
import { routePaths } from "@/routes/route-paths";
import {
  ArrowUpRight,
  CalendarDays,
  Download,
  LayoutGrid,
  Package,
  Printer,
  ReceiptText,
  Trash2,
  UserRound,
  UsersRound,
} from "lucide-react";
import { CashRegisterRetailDrawer } from "@/modules/cash-register/components/CashRegisterRetailDrawer";
import { getQuotesCopy, getQuotationStatusLabel } from "@/modules/quotes/i18n/quotes-copy";
import type { QuotationDetail } from "@/modules/quotes/types/quotation";
import {
  formatQuotationCurrency,
  formatQuotationDate,
} from "@/modules/quotes/utils/quotation-utils";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import { DrawerActionFooter } from "@/shared/components/ui/DrawerActionFooter";
import { AppButton } from "@/shared/components/ui/AppButton";
import styles from "./QuotationDetailDrawer.module.css";

type QuotationDetailDrawerProps = {
  languageCode: AppLanguageCode;
  quotation: QuotationDetail | null;
  isOpen: boolean;
  isLoading: boolean;
  isWorking: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  onClose: () => void;
  onDelete: () => Promise<void>;
  onConvert: () => void;
  onDownload: () => Promise<void>;
  onPrint: () => Promise<void>;
};

function getDiscountPercentage(quotation: QuotationDetail) {
  const baseTotal = quotation.subtotal + quotation.discountTotal;

  if (baseTotal <= 0) {
    return 0;
  }

  return Math.round((quotation.discountTotal / baseTotal) * 100);
}

function formatDrawerDateTime(value: string, languageCode: AppLanguageCode) {
  const date = new Date(value);
  const locale = languageCode === "en" ? "en-US" : "es-CO";
  const time = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
  const day = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);

  return `${time} | ${day}`;
}

function formatUnits(quantity: number, languageCode: AppLanguageCode) {
  const normalizedQuantity = Number(quantity) || 0;

  if (languageCode === "en") {
    return `${normalizedQuantity} ${
      normalizedQuantity === 1 ? "unit" : "units"
    }`;
  }

  return `${normalizedQuantity} ${
    normalizedQuantity === 1 ? "Unidad" : "Unidades"
  }`;
}

export function QuotationDetailDrawer({
  languageCode,
  quotation,
  isOpen,
  isLoading,
  isWorking,
  errorMessage,
  onRetry,
  onClose,
  onDelete,
  onConvert,
  onDownload,
  onPrint,
}: QuotationDetailDrawerProps) {
  const copy = getQuotesCopy(languageCode);
  const tabsId = useId();
  const [tab, setTab] = useState<"summary" | "items">("summary");
  useEffect(() => { setTab("summary"); }, [isOpen, quotation?.id]);
  const canDelete =
    quotation &&
    (quotation.status === "DRAFT" || quotation.status === "REJECTED");
  const discountPercentage = quotation ? getDiscountPercentage(quotation) : 0;

  return (
    <CashRegisterRetailDrawer
      bodyClassName={styles.body}
      footer={
        quotation ? (
          <DrawerActionFooter layout="stack">
            <div className={styles.documentActions}>
              <AppButton
                disabled={isWorking}
                startIcon={<Printer size={18} strokeWidth={2.4} />}
                type="button"
                variant="outline"
                onClick={() => void onPrint()}
              >
                {copy.detailPrint}
              </AppButton>
              <AppButton
                disabled={isWorking}
                startIcon={<Download size={18} strokeWidth={2.4} />}
                type="button"
                variant="secondary"
                onClick={() => void onDownload()}
              >
                {copy.detailDownload}
              </AppButton>
            </div>

            {quotation.canConvert ? (
              <AppButton
                disabled={isWorking}
                fullWidth
                startIcon={<ReceiptText size={17} strokeWidth={2.4} />}
                type="button"
                variant="success"
                onClick={onConvert}
              >
                {copy.detailConvert}
              </AppButton>
            ) : null}

            {canDelete ? (
              <AppButton
                disabled={isWorking}
                fullWidth
                startIcon={<Trash2 size={17} strokeWidth={2.4} />}
                type="button"
                variant="danger"
                onClick={() => void onDelete()}
              >
                {copy.detailDelete}
              </AppButton>
            ) : null}
          </DrawerActionFooter>
        ) : undefined
      }
      footerClassName={styles.drawerFooter}
      isOpen={isOpen}
      ariaLabel={copy.detailTitle}
      title={quotation?.fullNumber ?? copy.detailTitle}
      description={copy.detailTitle}
      headerStatus={quotation && (
        <span className={styles.status} data-status={quotation.status}>
          {getQuotationStatusLabel(quotation.status, languageCode)}
        </span>
      )}
      scrollKey={tab}
      navigation={quotation && <DrawerTabs id={tabsId} label={copy.detailTitle} value={tab} onChange={setTab} tabs={[
        { value: "summary", label: languageCode === "en" ? "Overview" : "Resumen", icon: <LayoutGrid aria-hidden="true" /> },
        { value: "items", label: languageCode === "en" ? "Products" : "Productos", icon: <Package aria-hidden="true" />, count: quotation.itemCount },
      ]} />}
      onClose={onClose}
    >
      {errorMessage ? (
        <div className={styles.feedback} role="alert">
          <p>{errorMessage}</p>
          {!quotation ? (
            <AppButton size="sm" variant="secondary" onClick={onRetry}>
              {languageCode === "en" ? "Try again" : "Reintentar"}
            </AppButton>
          ) : null}
        </div>
      ) : null}
      {isLoading && !errorMessage ? (
        <div className={styles.loading} role="status">
          {languageCode === "en" ? "Loading quote…" : "Cargando cotización…"}
        </div>
      ) : null}
      {quotation ? (
        <div className={styles.layout}>
          <DrawerTabPanel id={tabsId} tab="summary" activeTab={tab}>
          <section className={styles.headerBlock} aria-label={copy.detailSummary}>
            <p className={styles.concept}>{quotation.concept ?? copy.noConcept}</p>
            <dl className={styles.metricsBlock}>
              <div className={styles.totalBlock}>
                <dt>{copy.grandTotal}</dt>
                <dd>{formatQuotationCurrency(quotation.total, languageCode)}</dd>
              </div>
              <div>
                <dt>{copy.detailValidity}</dt>
                <dd>{formatQuotationDate(quotation.validUntil, languageCode)}</dd>
              </div>
              {quotation.discountTotal > 0 ? (
                <div>
                  <dt>{copy.detailDiscountPercent.replace("{percent}", discountPercentage.toString())}</dt>
                  <dd>{formatQuotationCurrency(quotation.discountTotal, languageCode)}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          {quotation.convertedSaleId ? (
            <Link className={styles.saleLink} to={`${routePaths.sales}/${encodeURIComponent(quotation.convertedSaleId)}`}>
              <ReceiptText aria-hidden="true" size={18} />
              <span>{copy.detailConvertedSale} {quotation.convertedSaleNumber}</span>
              <ArrowUpRight aria-hidden="true" size={16} />
            </Link>
          ) : null}

          <dl className={styles.metaBlock}>
            <div>
              <dt><UserRound aria-hidden="true" />{copy.detailCustomer}</dt>
              <dd>{quotation.customer?.name ?? copy.noCustomer}</dd>
            </div>
            <div>
              <dt><UsersRound aria-hidden="true" />{copy.detailCreator}</dt>
              <dd>{quotation.creatorName ?? "—"}</dd>
            </div>
            <div className={styles.timestamp}>
              <dt><CalendarDays aria-hidden="true" />{copy.detailCreatedAt}</dt>
              <dd>{formatDrawerDateTime(quotation.createdAt, languageCode)}</dd>
            </div>
          </dl>

          {quotation.notes || quotation.terms ? (
            <dl className={styles.metaBlock}>
              {quotation.notes ? <div><dt>{copy.detailNotes}</dt><dd>{quotation.notes}</dd></div> : null}
              {quotation.terms ? <div><dt>{copy.detailTerms}</dt><dd>{quotation.terms}</dd></div> : null}
            </dl>
          ) : null}
          </DrawerTabPanel>
          <DrawerTabPanel id={tabsId} tab="items" activeTab={tab}>
          <section className={styles.itemsBlock}>
            <h4>{copy.detailItems} <span>{quotation.itemCount}</span></h4>
            <div className={styles.itemsList}>
              {quotation.items.map((item) => (
                <article className={styles.itemRow} key={item.id}>
                  <span className={styles.itemThumb} aria-hidden="true">
                    <Package size={20} strokeWidth={2.2} />
                  </span>
                  <div className={styles.itemCopy}>
                    <strong>{item.name}</strong>
                    <span>
                      {formatUnits(item.quantity, languageCode)}
                      {item.productCode ? ` · ${item.productCode}` : ""}
                    </span>
                  </div>
                  <div className={styles.itemTotals}>
                    <strong>
                      {formatQuotationCurrency(item.total, languageCode)}
                    </strong>
                    <span>
                      {formatQuotationCurrency(item.unitPrice, languageCode)}
                      {" x "}
                      {formatUnits(item.quantity, languageCode)}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </section>
          </DrawerTabPanel>
        </div>
      ) : null}
    </CashRegisterRetailDrawer>
  );
}
