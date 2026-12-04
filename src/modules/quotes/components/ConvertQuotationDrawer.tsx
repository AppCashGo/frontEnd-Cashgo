import { ArrowRight, Banknote, Wallet, X } from "lucide-react";
import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { SalesPaymentIcon } from "@/modules/sales/components/SalesVisuals";
import { AppButton } from "@/shared/components/ui/AppButton";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useId } from "react";
import { useForm } from "react-hook-form";
import { CashRegisterRetailDrawer } from "@/modules/cash-register/components/CashRegisterRetailDrawer";
import type { CashRegisterPaymentMethod } from "@/modules/cash-register/types/cash-register";
import { getQuotesCopy } from "@/modules/quotes/i18n/quotes-copy";
import {
  getConvertQuotationFormSchema,
  type ConvertQuotationFormValues,
} from "@/modules/quotes/schemas/convert-quotation-form-schema";
import type {
  ConvertQuotationToSaleInput,
  QuotationDetail,
} from "@/modules/quotes/types/quotation";
import {
  formatQuotationCurrency,
  formatQuotationDate,
} from "@/modules/quotes/utils/quotation-utils";
import type { CustomerSummary } from "@/modules/customers/types/customer";
import { DrawerActionFooter } from "@/shared/components/ui/DrawerActionFooter";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./ConvertQuotationDrawer.module.css";

type ConvertQuotationDrawerProps = {
  languageCode: AppLanguageCode;
  quotation: QuotationDetail | null;
  customers: CustomerSummary[];
  activeCashRegisterId?: string;
  isOpen: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (input: ConvertQuotationToSaleInput) => Promise<void>;
};

type PaymentMethodOption = {
  value: Exclude<CashRegisterPaymentMethod, "CREDIT">;
  labelEs: string;
  labelEn: string;
};

const paymentMethodOptions: PaymentMethodOption[] = [
  { value: "CASH", labelEs: "Efectivo", labelEn: "Cash" },
  { value: "CARD", labelEs: "Tarjeta", labelEn: "Card" },
  { value: "TRANSFER", labelEs: "Transferencia bancaria", labelEn: "Bank transfer" },
  { value: "DIGITAL_WALLET", labelEs: "Nequi / Daviplata", labelEn: "Nequi / Daviplata" },
  { value: "BANK_DEPOSIT", labelEs: "Consignación bancaria", labelEn: "Bank deposit" },
  { value: "OTHER", labelEs: "Otro", labelEn: "Other" },
];

function normalizeOptionalText(value: string | undefined) {
  const trimmedValue = value?.trim();

  return trimmedValue ? trimmedValue : undefined;
}

function getDefaultValues(
  quotation: QuotationDetail | null,
): ConvertQuotationFormValues {
  return {
    paymentStatus: "PAID",
    customerId: quotation?.customer?.id ?? "",
    paymentMethod: "CASH",
    dueDate: quotation?.validUntil?.slice(0, 10) ?? "",
    notes: quotation?.notes ?? "",
  };
}

export function ConvertQuotationDrawer({
  languageCode,
  quotation,
  customers,
  activeCashRegisterId,
  isOpen,
  isSubmitting,
  onClose,
  onSubmit,
}: ConvertQuotationDrawerProps) {
  const copy = getQuotesCopy(languageCode);
  const formId = useId();
  const customerErrorId = `${formId}-customer-error`;
  const {
    register,
    watch,
    handleSubmit,
    reset,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<ConvertQuotationFormValues>({
    resolver: zodResolver(getConvertQuotationFormSchema(languageCode)),
    defaultValues: getDefaultValues(quotation),
  });
  const paymentStatus = watch("paymentStatus");
  const paymentMethod = watch("paymentMethod");

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    reset(getDefaultValues(quotation));
  }, [isOpen, quotation, reset]);

  function handleClose() {
    reset(getDefaultValues(quotation));
    onClose();
  }

  const submitConversion = handleSubmit(async (values) => {
    try {
      if (!quotation) {
        return;
      }

      await onSubmit({
        paymentStatus: values.paymentStatus,
        customerId: normalizeOptionalText(values.customerId),
        dueDate:
          values.paymentStatus === "CREDIT"
            ? normalizeOptionalText(values.dueDate)
            : undefined,
        notes: normalizeOptionalText(values.notes),
        cashRegisterId:
          values.paymentStatus === "PAID" ? activeCashRegisterId : undefined,
        payments:
          values.paymentStatus === "PAID" && values.paymentMethod
            ? [
                {
                  method: values.paymentMethod,
                  amount: quotation.total,
                },
              ]
            : undefined,
      });
      reset(getDefaultValues(quotation));
    } catch (error) {
      setError("root", {
        message: getErrorMessage(error, copy.actionError),
      });
    }
  });

  return (
    <CashRegisterRetailDrawer
      confirmClose
      description={copy.convertDescription}
      footer={
        <DrawerActionFooter className={styles.footerActions} layout="inline">
          <AppButton
            disabled={isSubmitting}
            startIcon={<X size={17} />}
            type="button"
            variant="outline"
            onClick={handleClose}
          >
            {copy.cancelAction}
          </AppButton>
          <AppButton
            disabled={isSubmitting || !quotation}
            endIcon={<ArrowRight size={17} />}
            form={formId}
            isLoading={isSubmitting}
            loadingLabel={copy.convertSubmitLoading}
            type="submit"
          >
            {copy.convertSubmit}
          </AppButton>
        </DrawerActionFooter>
      }
      isOpen={isOpen}
      title={copy.convertTitle}
      onClose={handleClose}
    >
      {quotation ? (
        <form
          id={formId}
          className={styles.layout}
          noValidate
          onSubmit={submitConversion}
        >
          <section className={styles.section}>
            <div className={styles.summaryCard}>
              <span className={styles.summaryLabel}>{quotation.fullNumber} · {copy.convertTotal}</span>
              <strong>{formatQuotationCurrency(quotation.total, languageCode)}</strong>
              <span className={styles.summaryHint}>
                {copy.detailValidity}:{" "}
                {formatQuotationDate(quotation.validUntil, languageCode)}
              </span>
            </div>
          </section>

          <section className={styles.checkoutSection}>
            <div className={styles.segmentedControl} role="group" aria-label={languageCode === "en" ? "Payment status" : "Condición de pago"}>
              <button
                className={`${styles.segmentButton} ${
                  paymentStatus === "PAID" ? styles.segmentButtonActive : ""
                }`}
                aria-pressed={paymentStatus === "PAID"}
                type="button"
                onClick={() => {
                  setValue("paymentStatus", "PAID");
                  clearErrors("customerId");
                }}
              >
                <Banknote aria-hidden="true" size={17} />
                {copy.convertPaid}
              </button>
              <button
                className={`${styles.segmentButton} ${
                  paymentStatus === "CREDIT" ? styles.segmentButtonActive : ""
                }`}
                aria-pressed={paymentStatus === "CREDIT"}
                type="button"
                onClick={() => setValue("paymentStatus", "CREDIT")}
              >
                <Wallet aria-hidden="true" size={17} />
                {copy.convertCredit}
              </button>
            </div>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                {copy.convertCustomer}
                {paymentStatus === "CREDIT" ? " *" : ""}
              </span>
              <SearchableSelect
                aria-describedby={errors.customerId ? customerErrorId : undefined}
                aria-invalid={Boolean(errors.customerId)}
                aria-label={copy.convertCustomer}
                required={paymentStatus === "CREDIT"}
                className={styles.select}
                {...register("customerId")}
              >
                <option value="">{copy.noCustomer}</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </SearchableSelect>
              {errors.customerId ? (
                <span className={styles.errorMessage} id={customerErrorId} role="alert">{errors.customerId.message}</span>
              ) : null}
            </label>

            {paymentStatus === "PAID" ? (
              <div className={styles.paymentMethods} role="group" aria-label={copy.convertPaymentMethod}>
                <span className={styles.fieldLabel}>{copy.convertPaymentMethod}</span>
                <div className={styles.paymentGrid}>
                  {paymentMethodOptions.map((option) => (
                    <button
                      key={option.value}
                      className={`${styles.paymentButton} ${
                        paymentMethod === option.value
                          ? styles.paymentButtonActive
                          : ""
                      }`}
                      aria-pressed={paymentMethod === option.value}
                      type="button"
                      onClick={() => setValue("paymentMethod", option.value)}
                    >
                      <SalesPaymentIcon method={option.value} />
                      {languageCode === "en" ? option.labelEn : option.labelEs}
                    </button>
                  ))}
                </div>
                {errors.paymentMethod ? (
                  <p className={styles.errorMessage}>{errors.paymentMethod.message}</p>
                ) : null}
                {activeCashRegisterId ? (
                  <p className={styles.helperText}>{copy.convertCashRegisterHint}</p>
                ) : null}
              </div>
            ) : (
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{copy.convertDueDate}</span>
                <input className={styles.input} type="date" {...register("dueDate")} />
              </label>
            )}

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.convertNote}</span>
              <textarea className={styles.textarea} rows={4} {...register("notes")} />
            </label>

            {errors.root?.message ? (
              <p className={styles.errorBanner} role="alert">{errors.root.message}</p>
            ) : null}
          </section>
        </form>
      ) : (
        <p className={styles.helperText}>{copy.detailMissing}</p>
      )}
    </CashRegisterRetailDrawer>
  );
}
