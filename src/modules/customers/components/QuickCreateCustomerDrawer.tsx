import { getInvoiceCustomerIssue } from '@/modules/customers/utils/invoice-customer-details'
import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { useEffect, useMemo, useRef, useState } from 'react'
import { BadgeCheck, CircleAlert, FileSearch, FileText, UserCheck, UserPlus } from 'lucide-react'
import { lookupElectronicBuyer } from '@/modules/billing/services/alanube-connection-api'
import { useCreateCustomerMutation } from '@/modules/customers/hooks/use-customers-query'
import type { CustomerSummary } from '@/modules/customers/types/customer'
import { DrawerActionFooter } from '@/shared/components/ui/DrawerActionFooter'
import { FormValidationAlert } from '@/shared/components/ui/FormValidationAlert'
import { SideDrawer } from '@/shared/components/ui/SideDrawer'
import { AppButton } from '@/shared/components/ui/AppButton'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './QuickCreateCustomerDrawer.module.css'

type QuickCreateCustomerDrawerProps = {
  customers: CustomerSummary[]
  fiscalLookupBusinessId?: string
  isOpen: boolean
  onClose: () => void
  onSelected: (customer: CustomerSummary) => void
}

type FormState = {
  name: string | null
  phone: string
  email: string | null
  documentType: string
  documentNumber: string
  address: string
}

const initialForm: FormState = {
  name: null,
  phone: '',
  email: null,
  documentType: 'CC',
  documentNumber: '',
  address: '',
}

const lookupFeedback = {
  loading: {
    icon: FileText,
    title: 'Consultando la DIAN',
    description: 'Buscando los datos del cliente con este documento.',
  },
  found: {
    icon: BadgeCheck,
    title: 'Datos encontrados',
    description: 'Revísalos antes de crear el cliente.',
  },
  empty: {
    icon: FileSearch,
    title: 'Sin datos para este documento',
    description: 'Puedes completar los campos manualmente.',
  },
  error: {
    icon: CircleAlert,
    title: 'No pudimos consultar la DIAN',
    description: 'Completa los datos o vuelve a salir del campo para reintentar.',
  },
}

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, '')
  return digits.length === 12 && digits.startsWith('57') ? digits.slice(2) : digits
}

function normalizeDocument(value: string) {
  return value.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
}

function normalizeFiscalDocument(value: string) {
  return value.trim().replace(/[.\s]/g, '').toUpperCase()
}

function normalizeOptionalValue(value: string) {
  const normalized = value.trim()
  return normalized.length > 0 ? normalized : null
}

export function QuickCreateCustomerDrawer({
  customers,
  fiscalLookupBusinessId,
  isOpen,
  onClose,
  onSelected,
}: QuickCreateCustomerDrawerProps) {
  const createCustomerMutation = useCreateCustomerMutation()
  const resetCreateCustomerMutation = createCustomerMutation.reset
  const [draft, setDraft] = useState<FormState>(initialForm)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [isLookingUp, setIsLookingUp] = useState(false)
  const [lookup, setLookup] = useState<{ name: string | null; email: string | null } | 'error' | null>(null)
  const activeLookup = useRef<AbortController | null>(null)
  const form = {
    ...draft,
    name: draft.name ?? (lookup && lookup !== 'error' ? lookup.name ?? '' : ''),
    email: draft.email ?? (lookup && lookup !== 'error' ? lookup.email ?? '' : ''),
  }

  useEffect(() => {
    if (!isOpen) {
      return
    }

    setDraft(initialForm)
    setValidationError(null)
    setLookup(null)
    setIsLookingUp(false)
    resetCreateCustomerMutation()

    return () => {
      activeLookup.current?.abort()
      activeLookup.current = null
    }
  }, [isOpen, resetCreateCustomerMutation])

  const existingCustomer = useMemo(() => {
    const number = normalizeDocument(form.documentNumber)
    if (number.length < 4) return null

    const matches = customers.filter(customer =>
      customer.documentNumber && normalizeDocument(customer.documentNumber) === number,
    )
    const sameType = matches.filter(customer =>
      customer.documentType?.trim().toUpperCase() === form.documentType,
    )
    if (sameType.length === 1) return sameType[0]
    if (matches.length === 1 && !matches[0].documentType?.trim()) return matches[0]
    return null
  }, [customers, form.documentNumber, form.documentType])

  const duplicateError = useMemo(() => {
    const name = normalizeText(form.name)
    const phone = normalizePhone(form.phone)
    const email = form.email.trim().toLowerCase()
    const documentNumber = normalizeDocument(form.documentNumber)

    if (name && customers.some((customer) => normalizeText(customer.name) === name)) {
      return 'Ya existe un cliente registrado con este nombre.'
    }

    if (
      phone &&
      customers.some(
        (customer) => customer.phone && normalizePhone(customer.phone) === phone,
      )
    ) {
      return 'Ya existe un cliente registrado con este celular.'
    }

    if (
      documentNumber &&
      customers.some(
        (customer) =>
          customer.documentNumber &&
          normalizeDocument(customer.documentNumber) === documentNumber,
      )
    ) {
      return 'Ya existe un cliente registrado con esta cédula o documento.'
    }

    if (
      email &&
      customers.some((customer) => customer.email?.trim().toLowerCase() === email)
    ) {
      return 'Ya existe un cliente registrado con este correo.'
    }

    return null
  }, [customers, form.documentNumber, form.email, form.name, form.phone])

  const updateField = (field: keyof FormState, value: string) => {
    const changesDocument =
      (field === 'documentType' && value !== form.documentType) ||
      (field === 'documentNumber' &&
        normalizeFiscalDocument(value) !== normalizeFiscalDocument(form.documentNumber))
    setDraft((current) => ({ ...current, [field]: value }))
    if (changesDocument) {
      activeLookup.current?.abort()
      activeLookup.current = null
      setIsLookingUp(false)
      setLookup(null)
    }
    setValidationError(null)
    resetCreateCustomerMutation()
  }

  const fiscalDocumentType =
    form.documentType === 'CC' || form.documentType === 'CE' || form.documentType === 'PASSPORT'
      ? form.documentType
      : null
  const fiscalDocumentNumber = normalizeFiscalDocument(form.documentNumber)
  const isFiscalDocumentValid = /^[A-Z0-9]{4,32}$/.test(fiscalDocumentNumber) &&
    fiscalDocumentNumber !== '222222222222' &&
    (fiscalDocumentType !== 'CC' || /^\d+$/.test(fiscalDocumentNumber))

  const handleFiscalLookup = async () => {
    if (
      !fiscalLookupBusinessId || !fiscalDocumentType || !isFiscalDocumentValid ||
      activeLookup.current || existingCustomer || createCustomerMutation.isPending ||
      (lookup && lookup !== 'error')
    ) return

    const request = new AbortController()
    activeLookup.current = request
    setIsLookingUp(true)
    try {
      const result = await lookupElectronicBuyer(fiscalLookupBusinessId, {
        documentType: fiscalDocumentType,
        documentNumber: fiscalDocumentNumber,
      }, request.signal)
      if (!request.signal.aborted) setLookup(result)
    } catch {
      if (!request.signal.aborted) setLookup('error')
    } finally {
      if (activeLookup.current === request) {
        activeLookup.current = null
        setIsLookingUp(false)
      }
    }
  }

  const handleSubmit = async () => {
    if (activeLookup.current) return
    if (existingCustomer) {
      onSelected(existingCustomer)
      return
    }

    const name = form.name.trim().replace(/\s+/g, ' ')
    const phone = normalizeOptionalValue(form.phone)
    const documentNumber = normalizeOptionalValue(form.documentNumber)

    if (name.length < 2) {
      setValidationError('Escribe un nombre de al menos 2 caracteres.')
      return
    }

    if (phone && normalizePhone(phone).length < 7) {
      setValidationError('Escribe un número de celular válido.')
      return
    }

    if (documentNumber && normalizeDocument(documentNumber).length < 4) {
      setValidationError('Escribe una cédula o documento válido.')
      return
    }

    if (duplicateError) {
      setValidationError(duplicateError)
      return
    }

    try {
      const customer = await createCustomerMutation.mutateAsync({
        name,
        phone,
        email: normalizeOptionalValue(form.email)?.toLowerCase() ?? null,
        documentType: documentNumber ? form.documentType : null,
        documentNumber,
        address: normalizeOptionalValue(form.address),
        balance: 0,
      })

      onSelected(customer)
    } catch {
      // The mutation exposes the server error below the form.
    }
  }

  const errorMessage =
    validationError ??
    (createCustomerMutation.error
      ? getErrorMessage(
          createCustomerMutation.error,
          'No fue posible crear el cliente. Intenta nuevamente.',
        )
      : null)
  const lookupStatus = isLookingUp ? 'loading'
    : lookup === 'error' ? 'error'
    : lookup ? (lookup.name || lookup.email ? 'found' : 'empty')
    : null
  const feedback = lookupStatus ? lookupFeedback[lookupStatus] : null
  const FeedbackIcon = feedback?.icon

  return (
    <SideDrawer
      closeLabel="Cerrar creación de cliente"
      confirmClose
      description="Regístralo sin salir de la venta y quedará seleccionado automáticamente."
      isCloseDisabled={createCustomerMutation.isPending}
      isOpen={isOpen}
      title="Crear cliente"
      titleAccessory={
        <span className={styles.iconBadge}>
          <UserPlus aria-hidden="true" size={21} strokeWidth={2.2} />
        </span>
      }
      footer={
        <DrawerActionFooter>
          <AppButton
            disabled={createCustomerMutation.isPending}
            variant="secondary"
            onClick={onClose}
          >
            Cancelar
          </AppButton>
          <AppButton
            form="quick-create-customer-form"
            disabled={isLookingUp}
            isLoading={createCustomerMutation.isPending}
            loadingLabel="Creando cliente…"
            startIcon={existingCustomer ? <UserCheck aria-hidden="true" /> : <UserPlus aria-hidden="true" />}
            type="submit"
          >
            {existingCustomer ? "Usar este cliente" : "Crear y seleccionar"}
          </AppButton>
        </DrawerActionFooter>
      }
      onClose={onClose}
    >
      <form
        className={styles.form}
        id="quick-create-customer-form"
        onSubmit={(event) => {
          event.preventDefault()
          void handleSubmit()
        }}
      >
        <div className={styles.documentGrid}>
          <label className={styles.field}>
            <span>Tipo de documento</span>
            <SearchableSelect
              aria-label="Tipo de documento"
              value={form.documentType}
              onChange={(event) => updateField('documentType', event.target.value)}
            >
              <option value="CC">Cédula (CC)</option>
              <option value="CE">Cédula extranjería</option>
              <option value="NIT">NIT</option>
              <option value="PASSPORT">Pasaporte</option>
            </SearchableSelect>
          </label>

          <label className={styles.field}>
            <span>Número de documento</span>
            <input
              autoFocus
              autoComplete="off"
              inputMode={form.documentType === 'CC' || form.documentType === 'NIT' ? 'numeric' : 'text'}
              maxLength={32}
              placeholder="Ej. 1001234567"
              type="text"
              value={form.documentNumber}
              onChange={(event) => updateField('documentNumber', event.target.value)}
              onBlur={() => void handleFiscalLookup()}
            />
          </label>
        </div>

        {existingCustomer ? (
          <div className={styles.customerMatch} role="status">
            <BadgeCheck aria-hidden="true" />
            <div>
              <span>Cliente de este negocio</span>
              <strong>{existingCustomer.name}</strong>
              <span>{existingCustomer.email || 'Sin correo registrado'}</span>
              <span>{getInvoiceCustomerIssue(existingCustomer) ?? 'Documento y correo listos para solicitar factura.'}</span>
            </div>
          </div>
        ) : (
          <>
            <div className={styles.lookupStatus} role="status" aria-atomic="true" aria-label="Consulta DIAN">
              {feedback && FeedbackIcon ? (
                <div className={styles.lookupCard} data-state={lookupStatus}>
                  <span className={styles.lookupIcon} aria-hidden="true">
                    <FeedbackIcon size={21} />
                  </span>
                  <div className={styles.lookupCopy}>
                    <strong>{feedback.title}</strong>
                    <small>{feedback.description}</small>
                  </div>
                  {isLookingUp ? <span className={styles.lookupTrack} aria-hidden="true" /> : null}
                </div>
              ) : null}
            </div>

            <label className={styles.field}>
              <span>Nombre o razón social *</span>
              <input
                autoComplete="name"
                maxLength={120}
                placeholder="Ej. María Torres"
                type="text"
                value={form.name}
                onChange={(event) => updateField('name', event.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span>Correo electrónico</span>
              <input
                autoComplete="email"
                maxLength={160}
                placeholder="cliente@correo.com"
                type="email"
                value={form.email}
                onChange={(event) => updateField('email', event.target.value)}
              />
            </label>

            <small className={styles.fiscalHint} role="status">
              {isLookingUp ? null : form.documentNumber
                ? getInvoiceCustomerIssue(form) ?? 'Documento y correo listos para solicitar factura.'
                : 'Para solicitar factura electrónica, registra el documento y el correo del cliente.'}
            </small>

            <label className={styles.field}>
              <span>Celular</span>
              <input
                autoComplete="tel"
                inputMode="tel"
                maxLength={24}
                placeholder="Ej. 320 123 4567"
                type="tel"
                value={form.phone}
                onChange={(event) => updateField('phone', event.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span>Dirección</span>
              <input
                autoComplete="street-address"
                maxLength={180}
                placeholder="Dirección del cliente"
                type="text"
                value={form.address}
                onChange={(event) => updateField('address', event.target.value)}
              />
            </label>

          </>
        )}

        {!existingCustomer && (duplicateError || errorMessage) ? (
          <FormValidationAlert message={errorMessage ?? duplicateError ?? ''} />
        ) : null}
      </form>
    </SideDrawer>
  )
}
