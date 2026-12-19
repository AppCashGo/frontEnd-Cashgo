import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { zodResolver } from '@hookform/resolvers/zod'
import { Building2, ChevronDown, ChevronUp, Save, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { BusinessCategoryPickerModal } from '@/shared/components/business/BusinessCategoryPickerModal'
import {
  businessProfileFormSchema,
  type BusinessProfileFormValues,
} from '@/modules/settings/schemas/business-settings-form-schema'
import type {
  BusinessProfileInput,
  BusinessSettings,
} from '@/modules/settings/types/settings'
import { SurfaceCard } from '@/shared/components/ui/SurfaceCard'
import { AppButton } from '@/shared/components/ui/AppButton'
import { SettingsAccordionHeading } from './SettingsAccordionHeading'
import { businessCategoryOptions } from '@/shared/constants/business-categories'
import { useAppTranslation } from '@/shared/i18n/use-app-translation'
import { formatDate } from '@/shared/utils/format-date'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import {
  IMAGE_UPLOAD_ACCEPT,
  validateImageUploadFile,
} from '@/shared/utils/image-upload-validation'
import { resolveApiAssetUrl } from '@/shared/services/api-client'
import { joinClassNames } from '@/shared/utils/join-class-names'
import styles from './BusinessSettingsPanel.module.css'

type BusinessSettingsPanelProps = {
  businessSettings: BusinessSettings | null
  errorMessage: string | null
  isLoading: boolean
  isLogoUploading?: boolean
  isSubmitting: boolean
  initialOpen?: boolean
  variant?: 'default' | 'retail'
  onLogoUpload?: (file: File) => Promise<void>
  onRetry: () => void
  onSubmit: (input: BusinessProfileInput) => Promise<void>
}

function getDefaultValues(
  businessSettings: BusinessSettings | null,
): BusinessProfileFormValues {
  return {
    businessName: businessSettings?.businessName ?? '',
    businessCategory:
      (businessSettings?.businessCategory as BusinessProfileFormValues['businessCategory']) ??
      'corner_store',
    legalName: businessSettings?.legalName ?? '',
    taxId: businessSettings?.taxId ?? '',
    city: businessSettings?.city ?? '',
    email: businessSettings?.email ?? '',
    phone: businessSettings?.phone ?? '',
    address: businessSettings?.address ?? '',
  }
}

function normalizeOptionalText(value: string) {
  const trimmedValue = value.trim()

  return trimmedValue.length > 0 ? trimmedValue : null
}

export function BusinessSettingsPanel({
  businessSettings,
  errorMessage,
  isLoading,
  isLogoUploading = false,
  isSubmitting,
  initialOpen = true,
  variant = 'default',
  onLogoUpload,
  onRetry,
  onSubmit,
}: BusinessSettingsPanelProps) {
  const [isCategoryModalOpen, setCategoryModalOpen] = useState(false)
  const [isRetailAccordionOpen, setRetailAccordionOpen] = useState(initialOpen)
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null)
  const [logoError, setLogoError] = useState<string | null>(null)
  const { dictionary } = useAppTranslation()
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<BusinessProfileFormValues>({
    resolver: zodResolver(businessProfileFormSchema),
    defaultValues: getDefaultValues(businessSettings),
    mode: 'onChange',
  })
  const selectedBusinessCategory = watch('businessCategory')

  useEffect(() => {
    reset(getDefaultValues(businessSettings))
  }, [businessSettings, reset])

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl)
      }
    }
  }, [logoPreviewUrl])

  const submitBusinessProfile = handleSubmit(async (values) => {
    try {
      await onSubmit({
        businessName: values.businessName.trim(),
        businessCategory: values.businessCategory,
        legalName: normalizeOptionalText(values.legalName),
        taxId: normalizeOptionalText(values.taxId),
        city: normalizeOptionalText(values.city),
        email: normalizeOptionalText(values.email)?.toLowerCase() ?? null,
        phone: normalizeOptionalText(values.phone),
        address: normalizeOptionalText(values.address),
      })
    } catch (error) {
      setError('root', {
        message: getErrorMessage(
          error,
          'No pudimos guardar el perfil del negocio en este momento. Inténtalo nuevamente.',
        ),
      })
    }
  })

  const isDisabled = isLoading || isSubmitting || errorMessage !== null
  const isSubmitDisabled = isDisabled || (variant === 'retail' && !isDirty)
  const storedLogoUrl = resolveApiAssetUrl(businessSettings?.logoUrl)
  const visibleLogoUrl = logoPreviewUrl ?? storedLogoUrl

  async function handleLogoChange(file: File | null) {
    if (!file) {
      return
    }

    const validationError = validateImageUploadFile(file)

    if (validationError) {
      setLogoError(validationError)
      return
    }

    setLogoError(null)
    setLogoPreviewUrl((currentPreviewUrl) => {
      if (currentPreviewUrl) {
        URL.revokeObjectURL(currentPreviewUrl)
      }

      return URL.createObjectURL(file)
    })

    if (!onLogoUpload) {
      return
    }

    try {
      await onLogoUpload(file)
      setLogoPreviewUrl(null)
    } catch (error) {
      setLogoPreviewUrl(null)
      setLogoError(
        getErrorMessage(
          error,
          'No pudimos subir el logo. Revisa que sea PNG, JPG o WEBP y pese menos de 2 MB.',
        ),
      )
    }
  }

  if (variant === 'retail') {
    return (
      <details
        className={styles.retailAccordion}
        open={isRetailAccordionOpen}
        onToggle={(event) => {
          setRetailAccordionOpen(event.currentTarget.open)
        }}
      >
        <summary className={styles.retailAccordionSummary}>
          <SettingsAccordionHeading
            description="Identidad, contacto, ubicación y logo"
            icon={<Building2 />}
            title="Datos del negocio"
          />
          {isRetailAccordionOpen ? (
            <ChevronUp aria-hidden="true" className={styles.retailAccordionIcon} />
          ) : (
            <ChevronDown
              aria-hidden="true"
              className={styles.retailAccordionIcon}
            />
          )}
        </summary>

        <div className={styles.retailAccordionBody}>
          {errorMessage ? (
            <div className={styles.feedbackCard} role="alert">
              <p className={styles.feedbackTitle}>
                No pudimos cargar la configuración del negocio
              </p>
              <p className={styles.feedbackDescription}>{errorMessage}</p>
              <button
                className={styles.feedbackButton}
                type="button"
                onClick={onRetry}
              >
                Reintentar
              </button>
            </div>
          ) : null}

          <form
            className={styles.retailForm}
            noValidate
            onSubmit={submitBusinessProfile}
          >
            <label className={styles.logoUploader}>
              <input
                accept={IMAGE_UPLOAD_ACCEPT}
                aria-label={visibleLogoUrl ? 'Cambiar logo del negocio' : 'Cargar logo del negocio'}
                className={styles.logoInput}
                disabled={isDisabled || isLogoUploading}
                type="file"
                onChange={(event) => {
                  void handleLogoChange(event.target.files?.[0] ?? null)
                  event.currentTarget.value = ''
                }}
              />
              <span aria-hidden="true" className={styles.logoTile}>
                {visibleLogoUrl ? (
                  <img alt="" className={styles.logoPreview} src={visibleLogoUrl} />
                ) : (
                  <Building2 className={styles.logoIcon} />
                )}
              </span>
              <span className={styles.logoCopy}>
                <strong>Logo del negocio</strong>
                <span>PNG, JPG o WEBP · hasta 2 MB</span>
                <span className={styles.logoAction}>
                  <Upload aria-hidden="true" size={16} />
                  {isLogoUploading
                    ? 'Subiendo…'
                    : visibleLogoUrl ? 'Cambiar logo' : 'Cargar logo'}
                </span>
              </span>
            </label>
            {businessSettings?.alanubeLogoSyncStatus === 'synced' && (
              <p className={styles.logoSyncStatus} role="status">Logo sincronizado con la facturación electrónica de Alanube.</p>
            )}
            {businessSettings?.alanubeLogoSyncStatus === 'pending' && (
              <p className={`${styles.logoSyncStatus} ${styles.logoSyncPending}`} role="status">El logo está guardado en CashGo. La sincronización con Alanube está pendiente y se reintentará al verificar la facturación o emitir una factura.</p>
            )}
            {logoError ? (
              <div className={styles.errorBanner} role="alert">
                {logoError}
              </div>
            ) : null}

            <div className={styles.retailGrid}>
              <div className={styles.retailField}>
                <label className={styles.retailLabel} htmlFor="settings-business-category">
                  Tipo de negocio*
                </label>
                <SearchableSelect
                  id="settings-business-category"
                  aria-invalid={Boolean(errors.businessCategory)}
                  className={styles.retailInput}
                  disabled={isDisabled}
                  value={selectedBusinessCategory}
                  {...register('businessCategory')}
                >
                  {businessCategoryOptions.map((category) => (
                    <option key={category} value={category}>
                      {dictionary.categories[category]}
                    </option>
                  ))}
                </SearchableSelect>
                {errors.businessCategory ? (
                  <span className={styles.errorMessage}>
                    {errors.businessCategory.message}
                  </span>
                ) : null}
              </div>

              <label className={styles.retailField}>
                <span className={styles.retailLabel}>Nombre del negocio*</span>
                <input
                  aria-invalid={Boolean(errors.businessName)}
                  className={styles.retailInput}
                  disabled={isDisabled}
                  placeholder="Escribe el nombre"
                  type="text"
                  {...register('businessName')}
                />
                {errors.businessName ? (
                  <span className={styles.errorMessage}>
                    {errors.businessName.message}
                  </span>
                ) : null}
              </label>

              <label className={styles.retailField}>
                <span className={styles.retailLabel}>Dirección del negocio</span>
                <input
                  aria-invalid={Boolean(errors.address)}
                  className={styles.retailInput}
                  disabled={isDisabled}
                  placeholder="Escribe la dirección"
                  type="text"
                  {...register('address')}
                />
                {errors.address ? (
                  <span className={styles.errorMessage}>
                    {errors.address.message}
                  </span>
                ) : null}
              </label>

              <label className={styles.retailField}>
                <span className={styles.retailLabel}>
                  Ciudad donde se ubica el negocio
                </span>
                <input
                  aria-invalid={Boolean(errors.city)}
                  className={styles.retailInput}
                  disabled={isDisabled}
                  placeholder="Escribe la ciudad"
                  type="text"
                  {...register('city')}
                />
                {errors.city ? (
                  <span className={styles.errorMessage}>{errors.city.message}</span>
                ) : null}
              </label>

              <label className={styles.retailField}>
                <span className={styles.retailLabel}>Número de celular</span>
                <span className={styles.phoneField}>
                  <span className={styles.countrySelect} aria-hidden="true">
                    <span className={styles.flagColombia} />
                  </span>
                  <input
                    aria-invalid={Boolean(errors.phone)}
                    className={styles.phoneInput}
                    disabled={isDisabled}
                    inputMode="tel"
                    placeholder="Escribe el número"
                    type="tel"
                    {...register('phone')}
                  />
                </span>
                {errors.phone ? (
                  <span className={styles.errorMessage}>{errors.phone.message}</span>
                ) : null}
              </label>

              <label className={styles.retailField}>
                <span className={styles.retailLabel}>Correo electrónico</span>
                <input
                  aria-invalid={Boolean(errors.email)}
                  className={styles.retailInput}
                  disabled={isDisabled}
                  placeholder="Escribe el correo"
                  type="email"
                  {...register('email')}
                />
                {errors.email ? (
                  <span className={styles.errorMessage}>{errors.email.message}</span>
                ) : null}
              </label>

              <label className={styles.retailField}>
                <span className={styles.retailLabel}>Nombre legal según el RUT</span>
                <input
                  aria-invalid={Boolean(errors.legalName)}
                  className={styles.retailInput}
                  disabled={isDisabled}
                  placeholder="Nombre del titular o razón social"
                  type="text"
                  {...register('legalName')}
                />
                {errors.legalName && <span className={styles.errorMessage}>{errors.legalName.message}</span>}
              </label>

              <label className={styles.retailField}>
                <span className={styles.retailLabel}>Número de documento</span>
                <input
                  aria-invalid={Boolean(errors.taxId)}
                  className={styles.retailInput}
                  disabled={isDisabled}
                  placeholder="Escribe el número de documento"
                  type="text"
                  {...register('taxId')}
                />
                {errors.taxId ? (
                  <span className={styles.errorMessage}>{errors.taxId.message}</span>
                ) : null}
              </label>
            </div>

            <div className={styles.retailButtonField}>
              <AppButton
                disabled={isSubmitDisabled}
                isLoading={isSubmitting}
                loadingLabel="Guardando cambios..."
                startIcon={<Save aria-hidden="true" size={17} />}
                type="submit"
              >
                Guardar cambios
              </AppButton>
            </div>

            {errors.root?.message ? (
              <div className={styles.errorBanner} role="alert">
                {errors.root.message}
              </div>
            ) : null}
          </form>
        </div>
      </details>
    )
  }

  return (
    <>
      <SurfaceCard className={joinClassNames(styles.card)}>
        <div className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Perfil del negocio</p>
            <h3 className={styles.title}>
              Mantén actualizada la identidad comercial y operativa del negocio.
            </h3>
            <p className={styles.description}>
              Esta información alimenta la apariencia del espacio, los módulos
              visibles y la configuración estructural de toda la plataforma.
            </p>
          </div>

          <div className={styles.headerMeta}>
            <span className={styles.statusPill}>
              {businessSettings ? 'Configurado' : 'Pendiente'}
            </span>
            {businessSettings ? (
              <span className={styles.updatedAt}>
                Actualizado {formatDate(businessSettings.updatedAt)}
              </span>
            ) : null}
          </div>
        </div>

        {errorMessage ? (
          <div className={styles.feedbackCard} role="alert">
            <p className={styles.feedbackTitle}>
              No pudimos cargar la configuración del negocio
            </p>
            <p className={styles.feedbackDescription}>{errorMessage}</p>
            <button className={styles.feedbackButton} type="button" onClick={onRetry}>
              Reintentar
            </button>
          </div>
        ) : null}

        <form className={styles.form} noValidate onSubmit={submitBusinessProfile}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="settings-business-name">
              Nombre del negocio
            </label>
            <input
              aria-describedby={
                errors.businessName ? 'settings-business-name-error' : undefined
              }
              aria-invalid={Boolean(errors.businessName)}
              className={styles.input}
              disabled={isDisabled}
              id="settings-business-name"
              placeholder="Cashgo Coffee House"
              type="text"
              {...register('businessName')}
            />
            {errors.businessName ? (
              <p className={styles.errorMessage} id="settings-business-name-error">
                {errors.businessName.message}
              </p>
            ) : null}
          </div>

          <div className={styles.field}>
            <span className={styles.label}>Categoría del negocio</span>
            <button
              className={styles.categoryButton}
              disabled={isDisabled}
              type="button"
              onClick={() => setCategoryModalOpen(true)}
            >
              {dictionary.categories[selectedBusinessCategory]}
            </button>
            {errors.businessCategory ? (
              <p className={styles.errorMessage}>{errors.businessCategory.message}</p>
            ) : null}
          </div>

          <div className={styles.inlineFields}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="settings-legal-name">
                Razón social
              </label>
              <input
                aria-describedby={
                  errors.legalName ? 'settings-legal-name-error' : undefined
                }
                aria-invalid={Boolean(errors.legalName)}
                className={styles.input}
                disabled={isDisabled}
                id="settings-legal-name"
                placeholder="Cashgo Coffee SAS"
                type="text"
                {...register('legalName')}
              />
              {errors.legalName ? (
                <p className={styles.errorMessage} id="settings-legal-name-error">
                  {errors.legalName.message}
                </p>
              ) : null}
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="settings-tax-id">
                NIT o ID fiscal
              </label>
              <input
                aria-describedby={errors.taxId ? 'settings-tax-id-error' : undefined}
                aria-invalid={Boolean(errors.taxId)}
                className={styles.input}
                disabled={isDisabled}
                id="settings-tax-id"
                placeholder="900123456"
                type="text"
                {...register('taxId')}
              />
              {errors.taxId ? (
                <p className={styles.errorMessage} id="settings-tax-id-error">
                  {errors.taxId.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className={styles.inlineFields}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="settings-email">
                Correo de contacto
              </label>
              <input
                aria-describedby={errors.email ? 'settings-email-error' : undefined}
                aria-invalid={Boolean(errors.email)}
                className={styles.input}
                disabled={isDisabled}
                id="settings-email"
                placeholder="admin@cashgo.com"
                type="email"
                {...register('email')}
              />
              {errors.email ? (
                <p className={styles.errorMessage} id="settings-email-error">
                  {errors.email.message}
                </p>
              ) : null}
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="settings-phone">
                Teléfono
              </label>
              <input
                aria-describedby={errors.phone ? 'settings-phone-error' : undefined}
                aria-invalid={Boolean(errors.phone)}
                className={styles.input}
                disabled={isDisabled}
                id="settings-phone"
                placeholder="+57 300 000 0000"
                type="text"
                {...register('phone')}
              />
              {errors.phone ? (
                <p className={styles.errorMessage} id="settings-phone-error">
                  {errors.phone.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="settings-address">
              Dirección
            </label>
            <textarea
              aria-describedby={errors.address ? 'settings-address-error' : undefined}
              aria-invalid={Boolean(errors.address)}
              className={styles.textarea}
              disabled={isDisabled}
              id="settings-address"
              placeholder="Calle, barrio y ciudad"
              rows={4}
              {...register('address')}
            />
            {errors.address ? (
              <p className={styles.errorMessage} id="settings-address-error">
                {errors.address.message}
              </p>
            ) : null}
          </div>

          {errors.root?.message ? (
            <div className={styles.errorBanner} role="alert">
              {errors.root.message}
            </div>
          ) : null}

          <div className={styles.footer}>
            <p className={styles.helperText}>
              {!businessSettings
                ? 'Crear este perfil también deja preparada la base fiscal del negocio para empezar a operar.'
                : 'Los cambios se guardan sobre el perfil global del negocio y ajustan la experiencia visible del sistema.'}
            </p>

            <AppButton
              disabled={isDisabled}
              isLoading={isSubmitting}
              loadingLabel={businessSettings ? 'Guardando perfil...' : 'Creando perfil...'}
              startIcon={<Save aria-hidden="true" size={17} />}
              type="submit"
            >
              {businessSettings ? 'Guardar perfil del negocio' : 'Crear perfil del negocio'}
            </AppButton>
          </div>
        </form>
      </SurfaceCard>

      <BusinessCategoryPickerModal
        isOpen={isCategoryModalOpen}
        selectedCategory={selectedBusinessCategory}
        onClose={() => setCategoryModalOpen(false)}
        onSelectCategory={(category) => {
          setValue('businessCategory', category, {
            shouldValidate: true,
          })
          setCategoryModalOpen(false)
        }}
      />
    </>
  )
}
