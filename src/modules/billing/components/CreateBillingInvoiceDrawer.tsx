import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarDays, Circle, CircleCheck, ReceiptText, Search, X } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { useForm } from "react-hook-form";
import { CashRegisterRetailDrawer } from "@/modules/cash-register/components/CashRegisterRetailDrawer";
import { useAvailableBillingSalesQuery } from "@/modules/billing/hooks/use-billing-query";
import {
  getBillingCopy,
  getBillingInvoiceTypeLabel,
} from "@/modules/billing/i18n/billing-copy";
import { getCreateBillingInvoiceFormSchema, type CreateBillingInvoiceFormValues } from "@/modules/billing/schemas/create-billing-invoice-form-schema";
import type {
  BillingAvailableSale,
  CreateBillingInvoiceInput,
} from "@/modules/billing/types/billing";
import {
  formatBillingCurrency,
  formatBillingDateTime,
} from "@/modules/billing/utils/format-billing";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import { AppButton } from "@/shared/components/ui/AppButton";
import { DrawerActionFooter } from "@/shared/components/ui/DrawerActionFooter";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import styles from "./BillingFormDrawer.module.css";

type CreateBillingInvoiceDrawerProps = {
  languageCode: AppLanguageCode;
  isOpen: boolean;
  isSubmitting: boolean;
  canIssueWithAlegra?: boolean;
  canIssueWithAlanube?: boolean;
  initialSaleSearch?: string;
  onClose: () => void;
  onSubmit: (input: CreateBillingInvoiceInput) => Promise<void>;
};

const defaultValues: CreateBillingInvoiceFormValues = {
  saleId: "",
  type: "SIMPLE_RECEIPT",
  note: "",
  invoiceNumber: "",
  cufe: "",
  issuedDate: "",
};

function getSaleLabel(
  sale: BillingAvailableSale,
) {
  return sale.customerName
    ? `${sale.saleNumber} · ${sale.customerName}`
    : sale.saleNumber;
}

export function CreateBillingInvoiceDrawer({
  languageCode,
  isOpen,
  isSubmitting,
  canIssueWithAlegra,
  canIssueWithAlanube,
  initialSaleSearch = "",
  onClose,
  onSubmit,
}: CreateBillingInvoiceDrawerProps) {
  const copy = getBillingCopy(languageCode);
  const formId = "billing-create-invoice-form";
  const [searchValue, setSearchValue] = useState(initialSaleSearch);
  const [selectedSnapshot, setSelectedSnapshot] = useState<BillingAvailableSale | null>(null);
  const deferredSearchValue = useDeferredValue(searchValue.trim());
  const availableSalesQuery = useAvailableBillingSalesQuery(
    deferredSearchValue,
    isOpen,
  );
  const availableSales = availableSalesQuery.data ?? [];
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    setError,
    formState: { errors },
  } = useForm<CreateBillingInvoiceFormValues>({
    resolver: zodResolver(getCreateBillingInvoiceFormSchema(languageCode)),
    defaultValues: {
      ...defaultValues,
      type: initialSaleSearch && canIssueWithAlanube ? "ALANUBE" : initialSaleSearch && canIssueWithAlegra ? "ALEGRA" : defaultValues.type,
    },
  });

  const selectedSaleId = watch("saleId");
  const documentType = watch("type");
  const isExternal = documentType === "ELECTRONIC_INVOICE";
  const isAlegra = documentType === "ALEGRA";
  const isAlanube = documentType === "ALANUBE";
  const isEnglish = languageCode === "en";
  const selectedSale =
    availableSales.find((sale) => sale.id === selectedSaleId) ??
    (selectedSnapshot?.id === selectedSaleId ? selectedSnapshot : null);

  async function submitInvoice(values: CreateBillingInvoiceFormValues) {
    try {
      await onSubmit({
        saleId: values.saleId,
        type: values.type === "ALEGRA" || values.type === "ALANUBE" ? "ELECTRONIC_INVOICE" : values.type,
        ...(values.type === "ALEGRA" ? { issueWithAlegra: true as const } : {}),
        ...(values.type === "ALANUBE" ? { issueWithAlanube: true as const } : {}),
        note: values.note?.trim() || null,
        ...(values.type === "ELECTRONIC_INVOICE" && values.invoiceNumber && values.cufe && values.issuedDate
          ? { externalInvoice: { number: values.invoiceNumber, cufe: values.cufe, issuedDate: values.issuedDate } }
          : {}),
      });
      reset(defaultValues);
      setSearchValue("");
      setSelectedSnapshot(null);
    } catch (error) {
      setError("root", {
        message:
          error instanceof Error && error.message
            ? error.message
            : copy.createInvoiceError,
      });
    }
  }

  function handleClose() {
    reset(defaultValues);
    setSearchValue("");
    setSelectedSnapshot(null);
    onClose();
  }

  return (
    <CashRegisterRetailDrawer
      confirmClose
      description={copy.createInvoiceDescription}
      footer={
        <DrawerActionFooter>
          <AppButton
            disabled={isSubmitting}
            startIcon={<X aria-hidden="true" size={17} />}
            type="button"
            variant="secondary"
            onClick={handleClose}
          >
            {languageCode === "en" ? "Cancel" : "Cancelar"}
          </AppButton>
          <AppButton
            disabled={isSubmitting}
            form={formId}
            isLoading={isSubmitting}
            loadingLabel={copy.saving}
            startIcon={<ReceiptText aria-hidden="true" size={17} />}
            type="submit"
          >
            {isAlegra
              ? (isEnglish ? "Issue electronic invoice" : "Emitir factura electrónica")
              : isExternal ? (isEnglish ? "Link invoice" : "Vincular factura") : copy.createInvoiceSubmit}
          </AppButton>
        </DrawerActionFooter>
      }
      isOpen={isOpen}
      title={copy.createInvoiceTitle}
      onClose={handleClose}
    >
      <form
        id={formId}
        className={styles.section}
        noValidate
        onSubmit={handleSubmit(submitInvoice)}
      >
        <section className={styles.section}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{copy.createInvoiceSearch}</span>
            <div className={styles.searchInput}>
              <Search aria-hidden="true" />
              <input
                placeholder={
                  languageCode === "en"
                    ? "E.g. SAL-000025 or customer name"
                    : "Ej. SAL-000025 o nombre del cliente"
                }
                type="search"
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
              />
            </div>
          </label>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>{copy.createInvoiceType}</span>
            <SearchableSelect className={styles.select} {...register("type")}>
              <option value="SIMPLE_RECEIPT">
                {getBillingInvoiceTypeLabel("SIMPLE_RECEIPT", languageCode)}
              </option>
              <option value="POS_DOCUMENT">
                {getBillingInvoiceTypeLabel("POS_DOCUMENT", languageCode)}
              </option>
              {canIssueWithAlanube && (
                <option value="ALANUBE">
                  {isEnglish ? "Electronic invoice via Alanube" : "Factura electrónica con Alanube"}
                </option>
              )}
              {canIssueWithAlegra && (
                <option value="ALEGRA">
                  {isEnglish ? "Electronic invoice via Alegra" : "Factura electrónica con Alegra"}
                </option>
              )}
              <option value="ELECTRONIC_INVOICE">
                {isEnglish ? "Externally issued electronic invoice" : "Factura electrónica emitida externamente"}
              </option>
            </SearchableSelect>
          </label>

          {isAlanube && (
            <p className={styles.externalHint}>
              {isEnglish ? "CashGo will request a real electronic invoice for this sale." : "CashGo solicitará la emisión real de esta venta ante la DIAN."}
            </p>
          )}
          {isAlegra && (
            <p className={styles.externalHint}>
              {isEnglish
                ? "CashGo checks the draft in Alegra and requests issuance for this sale."
                : "CashGo compara el borrador en Alegra con esta venta y solicita la emisión a la DIAN."}
            </p>
          )}
          {isExternal && (
            <div className={styles.section}>
              <p className={styles.externalHint}>
                {isEnglish
                  ? "Use the document already issued in DIAN or by your provider. Check that its customer and total match the selected sale."
                  : "Usa la factura ya emitida en la DIAN o por tu proveedor. Comprueba que el cliente y el total coincidan con la venta."}
              </p>
              <a href="https://catalogo-vpfe.dian.gov.co/User/Login" target="_blank" rel="noreferrer">
                {isEnglish ? "Open DIAN billing portal" : "Abrir portal de facturación DIAN"}
              </a>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{isEnglish ? "Full invoice number" : "Número completo de factura"}</span>
                <input className={styles.externalInput} maxLength={40} placeholder="FE123" {...register("invoiceNumber")} />
                {errors.invoiceNumber && <p className={styles.errorMessage}>{errors.invoiceNumber.message}</p>}
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>CUFE</span>
                <input className={styles.externalInput} maxLength={96} spellCheck={false} {...register("cufe")} />
                {errors.cufe && <p className={styles.errorMessage}>{errors.cufe.message}</p>}
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{isEnglish ? "Issue date" : "Fecha de expedición"}</span>
                <input className={styles.externalInput} type="date" {...register("issuedDate")} />
                {errors.issuedDate && <p className={styles.errorMessage}>{errors.issuedDate.message}</p>}
              </label>
            </div>
          )}

          {!isAlegra && !isAlanube && <details className={styles.noteDisclosure} open={errors.note ? true : undefined}>
            <summary>{copy.createInvoiceNote}</summary>
            <textarea aria-label={copy.createInvoiceNote} className={styles.textarea} rows={3} {...register("note")} />
            {errors.note ? (
              <p className={styles.errorMessage}>{errors.note.message}</p>
            ) : null}
          </details>}
        </section>

        {selectedSale ? (
          <div className={styles.invoiceSelection}>
            <CircleCheck aria-hidden="true" />
            <span><small>{copy.createInvoiceSelected}</small><strong>{getSaleLabel(selectedSale)}</strong></span>
            <strong>{formatBillingCurrency(selectedSale.total, languageCode)}</strong>
          </div>
        ) : null}

        <section className={styles.section}>
          <h4 className={styles.sectionEyebrow}>{copy.createInvoiceAvailableSales}</h4>

          {availableSalesQuery.isLoading ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>
                {languageCode === "en" ? "Loading sales..." : "Cargando ventas..."}
              </p>
            </div>
          ) : availableSalesQuery.isError ? (
            <div className={styles.availableSalesError} role="alert">
              <span>{languageCode === "en" ? "We could not load sales." : "No pudimos consultar las ventas."}</span>
              <AppButton size="sm" type="button" variant="secondary" onClick={() => void availableSalesQuery.refetch()}>
                {languageCode === "en" ? "Retry" : "Reintentar"}
              </AppButton>
            </div>
          ) : availableSales.length > 0 ? (
            <div className={styles.list}>
              {availableSales.map((sale) => {
                const isSelected = sale.id === selectedSaleId;

                return (
                  <button
                    aria-pressed={isSelected}
                    key={sale.id}
                    className={`${styles.optionCard} ${
                      isSelected ? styles.optionCardSelected : ""
                    }`}
                    type="button"
                    onClick={() => {
                      setSelectedSnapshot(sale);
                      setValue("saleId", sale.id, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                  >
                    <div className={styles.optionHeader}>
                      <div>
                          <p className={styles.optionTitle}>
                          {getSaleLabel(sale)}
                          </p>
                        <p className={styles.optionSubtitle}>
                          {formatBillingCurrency(sale.total, languageCode)}
                        </p>
                      </div>
                      {isSelected ? <CircleCheck aria-hidden="true" /> : <Circle aria-hidden="true" />}
                    </div>
                    <div className={styles.optionMeta}>
                      <span>
                        <CalendarDays aria-hidden="true" />
                        {formatBillingDateTime(sale.createdAt, languageCode)}
                      </span>
                      <span>
                        {copy.availableSaleBalance}:{" "}
                        {formatBillingCurrency(sale.balance, languageCode)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>{copy.createInvoiceEmptyTitle}</p>
              <p className={styles.emptyDescription}>
                {copy.createInvoiceEmptyDescription}
              </p>
            </div>
          )}

          {errors.saleId ? (
            <p className={styles.errorMessage}>{errors.saleId.message}</p>
          ) : null}
        </section>

        {errors.root?.message ? (
          <FormValidationAlert message={errors.root.message} />
        ) : null}
      </form>
    </CashRegisterRetailDrawer>
  );
}
