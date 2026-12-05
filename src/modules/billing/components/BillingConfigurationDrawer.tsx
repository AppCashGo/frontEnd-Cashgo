import { AlanubeSandboxCreditNumbering } from "./AlanubeSandboxCreditNumbering";
import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { zodResolver } from "@hookform/resolvers/zod";
import { Save, X } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { CashRegisterRetailDrawer } from "@/modules/cash-register/components/CashRegisterRetailDrawer";
import {
  getBillingConfigurationFormSchema,
  type BillingConfigurationFormValues,
} from "@/modules/billing/schemas/billing-configuration-form-schema";
import type {
  BillingConfiguration,
  BillingConfigurationInput,
} from "@/modules/billing/types/billing";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import { getBillingCopy } from "@/modules/billing/i18n/billing-copy";
import { AppButton } from "@/shared/components/ui/AppButton";
import { DrawerActionFooter } from "@/shared/components/ui/DrawerActionFooter";
import styles from "./BillingFormDrawer.module.css";

const taxResponsibilityOptions = [
  "No responsable de IVA",
  "Responsable de IVA",
  "Régimen simple de tributación",
  "Gran contribuyente",
  "Autorretenedor",
];

type BillingConfigurationDrawerProps = {
  businessId: string;
  languageCode: AppLanguageCode;
  configuration: BillingConfiguration | null;
  isOpen: boolean;
  isLoading: boolean;
  isSubmitting: boolean;
  resolutionOnly?: boolean;
  resolutionDraft?: BillingResolutionDraft | null;
  onClose: () => void;
  onSubmit: (input: BillingConfigurationInput) => Promise<void>;
};

export type BillingResolutionDraft = {
  resolution: string;
  prefix: string;
  startNumber: number;
  endNumber: number;
  startDate: string;
  endDate: string;
};

function getDefaultValues(
  configuration: BillingConfiguration | null,
  resolutionOnly: boolean,
  resolutionDraft?: BillingResolutionDraft | null,
): BillingConfigurationFormValues {
  const profile = resolutionOnly ? null : configuration;
  const resolution = configuration?.resolution ?? resolutionDraft;
  return {
    legalName: profile?.legalName ?? "",
    taxId: profile?.taxId ?? "",
    city: profile?.city ?? "",
    email: profile?.email ?? "",
    phone: profile?.phone ?? "",
    address: profile?.address ?? "",
    taxResponsibility: profile?.taxResponsibility ?? "",
    taxRegime: profile?.taxRegime ?? "",
    invoiceNote: profile?.invoiceNote ?? "",
    resolutionPrefix: resolution?.prefix ?? "",
    resolutionNumber: resolution?.resolution ?? "",
    resolutionStartNumber: resolution ? String(resolution.startNumber) : "",
    resolutionEndNumber: resolution ? String(resolution.endNumber) : "",
    resolutionCurrentNumber: configuration?.resolution
      ? String(configuration.resolution.currentNumber)
      : "",
    resolutionStartDate: resolution?.startDate.slice(0, 10) ?? "",
    resolutionEndDate: resolution?.endDate.slice(0, 10) ?? "",
    resolutionActive: configuration?.resolution?.isActive ?? false,
  };
}

function toNullableText(value?: string) {
  const trimmedValue = value?.trim() ?? "";

  return trimmedValue.length > 0 ? trimmedValue : null;
}

function toNullableNumber(value?: string) {
  const trimmedValue = value?.trim() ?? "";

  return trimmedValue.length > 0 ? Number(trimmedValue) : null;
}

export function BillingConfigurationDrawer({
  businessId,
  languageCode,
  configuration,
  isOpen,
  isLoading,
  isSubmitting,
  resolutionOnly = false,
  resolutionDraft,
  onClose,
  onSubmit,
}: BillingConfigurationDrawerProps) {
  const copy = getBillingCopy(languageCode);
  const formId = "billing-configuration-form";
  const {
    register,
    reset,
    handleSubmit,
    watch,
    setError,
    formState: { errors },
  } = useForm<BillingConfigurationFormValues>({
    resolver: zodResolver(getBillingConfigurationFormSchema(languageCode)),
    defaultValues: getDefaultValues(configuration, resolutionOnly, resolutionDraft),
  });
  const selectedTaxResponsibility = watch("taxResponsibility");
  const hasCustomTaxResponsibility = Boolean(
    selectedTaxResponsibility &&
      !taxResponsibilityOptions.includes(selectedTaxResponsibility),
  );

  useEffect(() => {
    reset(getDefaultValues(configuration, resolutionOnly, resolutionDraft));
  }, [configuration, reset, resolutionOnly, resolutionDraft]);

  const submitConfiguration = handleSubmit(async (values) => {
    try {
      await onSubmit({
        ...(!resolutionOnly && {
          legalName: toNullableText(values.legalName),
          taxId: toNullableText(values.taxId),
          city: toNullableText(values.city),
          email: toNullableText(values.email),
          phone: toNullableText(values.phone),
          address: toNullableText(values.address),
          taxResponsibility: toNullableText(values.taxResponsibility),
          taxRegime: toNullableText(values.taxRegime),
          invoiceNote: toNullableText(values.invoiceNote),
          resolutionActive: values.resolutionActive,
        }),
        resolutionPrefix: toNullableText(values.resolutionPrefix),
        resolutionNumber: toNullableText(values.resolutionNumber),
        resolutionStartNumber: toNullableNumber(values.resolutionStartNumber),
        resolutionEndNumber: toNullableNumber(values.resolutionEndNumber),
        resolutionCurrentNumber: toNullableNumber(values.resolutionCurrentNumber),
        resolutionStartDate: toNullableText(values.resolutionStartDate),
        resolutionEndDate: toNullableText(values.resolutionEndDate),
      });
    } catch (error) {
      setError("root", {
        message:
          error instanceof Error && error.message ? error.message : copy.configError,
      });
    }
  });

  return (
    <CashRegisterRetailDrawer
      confirmClose
      description={resolutionDraft
        ? "Confirma los datos traídos de la DIAN e ingresa el próximo consecutivo que debe usar CashGo."
        : resolutionOnly
          ? "Registra el prefijo, el rango y la vigencia de la resolución para este negocio."
          : copy.configDescription}
      footer={
        <DrawerActionFooter>
          <AppButton
            disabled={isSubmitting}
            startIcon={<X aria-hidden="true" size={17} />}
            type="button"
            variant="secondary"
            onClick={onClose}
          >
            {languageCode === "en" ? "Cancel" : "Cancelar"}
          </AppButton>
          <AppButton
            disabled={isSubmitting}
            form={formId}
            isLoading={isSubmitting}
            loadingLabel={copy.saving}
            startIcon={<Save aria-hidden="true" size={17} />}
            type="submit"
          >
            {copy.configSave}
          </AppButton>
        </DrawerActionFooter>
      }
      isOpen={isOpen}
      title={resolutionOnly ? "Resolución DIAN" : copy.configTitle}
      onClose={onClose}
    >
      <form
        id={formId}
        className={styles.section}
        noValidate
        onSubmit={submitConfiguration}
      >
        <section className={styles.section}>
          <div className={styles.summaryGrid}>
            <div className={styles.summaryCard}>
              <p className={styles.summaryLabel}>{copy.summaryTaxId}</p>
              <p className={styles.summaryValue}>
                {configuration?.taxId ?? "—"}
              </p>
            </div>
            <div className={styles.summaryCard}>
              <p className={styles.summaryLabel}>{copy.summaryResolution}</p>
              <p className={styles.summaryValue}>
                {configuration?.resolution?.resolution ?? copy.summaryMissingResolution}
              </p>
            </div>
          </div>
        </section>

        {!resolutionOnly && <section className={styles.section}>
          <h4 className={styles.sectionTitle}>{copy.configBusinessSection}</h4>
          <div className={styles.fieldGrid}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configLegalName}</span>
              <input className={styles.input} type="text" {...register("legalName")} />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configTaxId}</span>
              <input className={styles.input} type="text" {...register("taxId")} />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configCity}</span>
              <input className={styles.input} type="text" {...register("city")} />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configEmail}</span>
              <input className={styles.input} type="email" {...register("email")} />
              {errors.email ? (
                <p className={styles.errorMessage}>{errors.email.message}</p>
              ) : null}
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configPhone}</span>
              <input className={styles.input} type="text" {...register("phone")} />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configAddress}</span>
              <input className={styles.input} type="text" {...register("address")} />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                {copy.configTaxResponsibility}
              </span>
              <SearchableSelect className={styles.select} {...register("taxResponsibility")}>
                <option value="">Seleccionar...</option>
                {hasCustomTaxResponsibility ? (
                  <option value={selectedTaxResponsibility}>
                    {selectedTaxResponsibility}
                  </option>
                ) : null}
                {taxResponsibilityOptions.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </SearchableSelect>
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configTaxRegime}</span>
              <input className={styles.input} type="text" {...register("taxRegime")} />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configInvoiceNote}</span>
              <textarea
                className={styles.textarea}
                rows={4}
                {...register("invoiceNote")}
              />
            </label>
          </div>
        </section>}

        <section className={styles.section}>
          <h4 className={styles.sectionTitle}>{resolutionOnly ? "Numeración y vigencia" : copy.configResolutionSection}</h4>

          {!resolutionOnly && <label className={styles.checkboxCard}>
            <input type="checkbox" {...register("resolutionActive")} />
            <span className={styles.checkboxCopy}>
              <span className={styles.checkboxTitle}>
                {copy.configResolutionActive}
              </span>
              <span className={styles.checkboxDescription}>
                {copy.summaryPrefix}:{" "}
                {configuration?.resolution?.prefix ?? "—"} · {copy.summaryCurrentNumber}:{" "}
                {configuration?.resolution?.currentNumber ?? "—"}
              </span>
            </span>
          </label>}

          <div className={styles.fieldGrid}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configResolutionPrefix}</span>
              <input
                className={styles.input}
                type="text"
                {...register("resolutionPrefix")}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configResolutionNumber}</span>
              <input
                className={styles.input}
                type="text"
                {...register("resolutionNumber")}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                {copy.configResolutionStartNumber}
              </span>
              <input
                className={styles.input}
                inputMode="numeric"
                type="text"
                {...register("resolutionStartNumber")}
              />
              {errors.resolutionStartNumber ? (
                <p className={styles.errorMessage}>
                  {errors.resolutionStartNumber.message}
                </p>
              ) : null}
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                {copy.configResolutionEndNumber}
              </span>
              <input
                className={styles.input}
                inputMode="numeric"
                type="text"
                {...register("resolutionEndNumber")}
              />
              {errors.resolutionEndNumber ? (
                <p className={styles.errorMessage}>
                  {errors.resolutionEndNumber.message}
                </p>
              ) : null}
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                {resolutionOnly ? "Próximo consecutivo" : copy.configResolutionCurrentNumber}
              </span>
              <input
                className={styles.input}
                inputMode="numeric"
                type="text"
                {...register("resolutionCurrentNumber")}
              />
              {errors.resolutionCurrentNumber ? (
                <p className={styles.errorMessage}>
                  {errors.resolutionCurrentNumber.message}
                </p>
              ) : null}
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configResolutionStartDate}</span>
              <input
                className={styles.input}
                type="date"
                {...register("resolutionStartDate")}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>{copy.configResolutionEndDate}</span>
              <input
                className={styles.input}
                type="date"
                {...register("resolutionEndDate")}
              />
            </label>
          </div>
        </section>

        {errors.root?.message ? (
          <div className={styles.errorBanner}>{errors.root.message}</div>
        ) : null}

        {isLoading ? (
          <div className={styles.emptyState}>
            <p className={styles.emptyTitle}>
              {languageCode === "en" ? "Loading configuration..." : "Cargando configuración..."}
            </p>
          </div>
        ) : null}
      </form>
      {isOpen && !resolutionOnly && (
        <AlanubeSandboxCreditNumbering key={businessId} businessId={businessId} languageCode={languageCode} />
      )}
    </CashRegisterRetailDrawer>
  );
}
