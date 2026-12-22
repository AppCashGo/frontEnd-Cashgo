import {
  CalendarDays,
  CarFront,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  CreditCard,
  Link2,
  Pencil,
  Save,
  QrCode,
  ShoppingCart,
  Store,
  Sunrise,
  Sunset,
  Tag,
  Truck,
} from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { TimePicker12Hour } from "@/shared/components/ui";
import { formatTime12Hour } from "@/shared/utils/time";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { resolveApiAssetUrl } from "@/shared/services/api-client";
import type {
  BusinessSettings,
  BusinessVirtualCatalogSettingsInput,
  CatalogBusinessHour,
  CatalogOutOfStockBehavior,
  CatalogWeekdayId,
} from "@/modules/settings/types/settings";
import {
  buildCatalogUrl,
  buildDefaultCatalogSlug,
  extractCatalogSlug,
} from "@/modules/settings/utils/virtual-catalog";
import styles from "./VirtualCatalogSettingsPanel.module.css";
import { SettingsAccordionHeading } from "./SettingsAccordionHeading";

type VirtualCatalogSettingsPanelProps = {
  businessSettings: BusinessSettings | null;
  ordersAllowed?: boolean;
  errorMessage: string | null;
  isLoading: boolean;
  isSubmitting: boolean;
  isPaymentQrUploading: boolean;
  onPaymentQrUpload: (file: File) => Promise<void>;
  onRetry: () => void;
  onSubmit: (input: BusinessVirtualCatalogSettingsInput) => Promise<void>;
};

type SectionKey = "shopping" | "hours" | "stock" | "delivery" | "payment" | "url";

type FeedbackMessage = {
  section?: SectionKey;
  tone: "success" | "error";
  text: string;
};

type QuickSchedule = {
  opensAt: string;
  closesAt: string;
};

const weekdays: Array<{ id: CatalogWeekdayId; label: string }> = [
  { id: "monday", label: "Lunes" },
  { id: "tuesday", label: "Martes" },
  { id: "wednesday", label: "Miércoles" },
  { id: "thursday", label: "Jueves" },
  { id: "friday", label: "Viernes" },
  { id: "saturday", label: "Sábado" },
  { id: "sunday", label: "Domingo" },
];

const stockOptions: Array<{
  value: CatalogOutOfStockBehavior;
  label: string;
}> = [
  { value: "SHOW_NORMALLY", label: "Exhibir normalmente" },
  { value: "HIDE_FROM_CATALOG", label: "No mostrar en el catálogo" },
  { value: "SHOW_UNAVAILABLE", label: 'Mostrar "No disponible"' },
];

function buildDefaultHours(): CatalogBusinessHour[] {
  return weekdays.map((weekday) => ({
    day: weekday.id,
    enabled: false,
    opensAt: "08:00",
    closesAt: "22:00",
  }));
}

function mergeBusinessHours(
  storedHours: CatalogBusinessHour[] | null | undefined,
) {
  const storedByDay = new Map(
    (storedHours ?? []).map((businessHour) => [
      businessHour.day,
      businessHour,
    ]),
  );

  return buildDefaultHours().map((businessHour) => ({
    ...businessHour,
    ...storedByDay.get(businessHour.day),
  }));
}

export function VirtualCatalogSettingsPanel({
  businessSettings,
  ordersAllowed = true,
  errorMessage,
  isLoading,
  isSubmitting,
  isPaymentQrUploading,
  onPaymentQrUpload,
  onRetry,
  onSubmit,
}: VirtualCatalogSettingsPanelProps) {
  const defaultSlug = useMemo(
    () =>
      buildDefaultCatalogSlug({
        businessName: businessSettings?.businessName,
        businessId: businessSettings?.id,
      }),
    [businessSettings],
  );
  const [isOpen, setIsOpen] = useState(false);
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    shopping: false,
    hours: false,
    stock: false,
    delivery: false,
    payment: false,
    url: false,
  });
  const hoursId = useId();
  const [editingDay, setEditingDay] = useState<CatalogWeekdayId | null>(null);
  const [hoursSaveMode, setHoursSaveMode] = useState<"general" | "daily">("general");
  const [businessHours, setBusinessHours] = useState<CatalogBusinessHour[]>(
    buildDefaultHours,
  );
  const [quickSchedule, setQuickSchedule] = useState<QuickSchedule>({
    opensAt: "08:00",
    closesAt: "22:00",
  });
  const [outOfStockBehavior, setOutOfStockBehavior] =
    useState<CatalogOutOfStockBehavior>("SHOW_NORMALLY");
  const [shoppingEnabled, setShoppingEnabled] = useState(false);
  const [pickupEnabled, setPickupEnabled] = useState(false);
  const [deliveryEnabled, setDeliveryEnabled] = useState(false);
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [manualPaymentEnabled, setManualPaymentEnabled] = useState(false);
  const [manualPaymentHolder, setManualPaymentHolder] = useState("");
  const [manualPaymentKey, setManualPaymentKey] = useState("");
  const [catalogUrl, setCatalogUrl] = useState(buildCatalogUrl(defaultSlug));
  const [savingSection, setSavingSection] = useState<SectionKey | null>(null);
  const [feedbackMessage, setFeedbackMessage] =
    useState<FeedbackMessage | null>(null);

  const isDisabled = isLoading || isSubmitting || !businessSettings;
  const hoursDisabled = isDisabled || savingSection === "hours";
  const openDays = businessHours.filter((hour) => hour.enabled).length;
  const publishedOpenDays = businessSettings?.catalogBusinessHours?.filter((hour) => hour.enabled).length ?? 0;
  const hoursFeedback = feedbackMessage?.section === "hours" ? feedbackMessage : null;

  useEffect(() => {
    const nextBusinessHours = mergeBusinessHours(
      businessSettings?.catalogBusinessHours,
    );
    const scheduleReference =
      nextBusinessHours.find((businessHour) => businessHour.enabled) ??
      nextBusinessHours[0];

    setBusinessHours(nextBusinessHours);
    if (scheduleReference) {
      setQuickSchedule({
        opensAt:
          scheduleReference.opensAt === "00:00" &&
          scheduleReference.closesAt === "00:00"
            ? "08:00"
            : scheduleReference.opensAt,
        closesAt:
          scheduleReference.opensAt === "00:00" &&
          scheduleReference.closesAt === "00:00"
            ? "22:00"
            : scheduleReference.closesAt,
      });
    }
    setOutOfStockBehavior(
      businessSettings?.catalogOutOfStockBehavior ?? "SHOW_NORMALLY",
    );
    setShoppingEnabled(businessSettings?.catalogShoppingEnabled ?? false);
    setPickupEnabled(businessSettings?.catalogPickupEnabled ?? false);
    setDeliveryEnabled(businessSettings?.catalogDeliveryEnabled ?? false);
    setDeliveryFee(businessSettings?.catalogDeliveryFee ?? 0);
    setManualPaymentEnabled(
      businessSettings?.catalogManualPaymentEnabled ?? false,
    );
    setManualPaymentHolder(
      businessSettings?.catalogManualPaymentHolder ?? "",
    );
    setManualPaymentKey(businessSettings?.catalogManualPaymentKey ?? "");
    setCatalogUrl(
      buildCatalogUrl(businessSettings?.catalogSlug ?? defaultSlug),
    );
  }, [businessSettings, defaultSlug]);

  function toggleSection(sectionKey: SectionKey) {
    setOpenSections((currentSections) => ({
      ...currentSections,
      [sectionKey]: !currentSections[sectionKey],
    }));
  }

  function updateHour(
    day: CatalogWeekdayId,
    patch: Partial<Omit<CatalogBusinessHour, "day">>,
  ) {
    setBusinessHours((currentHours) =>
      currentHours.map((businessHour) =>
        businessHour.day === day ? { ...businessHour, ...patch } : businessHour,
      ),
    );
  }

  function toggleBusinessDay(day: CatalogWeekdayId, enabled: boolean) {
    updateHour(day, {
      enabled,
      ...(enabled
        ? {
            opensAt: quickSchedule.opensAt,
            closesAt: quickSchedule.closesAt,
          }
        : {}),
    });
  }

  function setEnabledDays(days: CatalogWeekdayId[]) {
    const enabledDays = new Set(days);
    setBusinessHours((currentHours) =>
      currentHours.map((businessHour) => ({
        ...businessHour,
        enabled: enabledDays.has(businessHour.day),
        ...(enabledDays.has(businessHour.day)
          ? {
              opensAt: quickSchedule.opensAt,
              closesAt: quickSchedule.closesAt,
            }
          : {}),
      })),
    );
  }

  async function saveSettings(
    sectionKey: SectionKey,
    input: BusinessVirtualCatalogSettingsInput,
    successMessage: string,
  ) {
    setSavingSection(sectionKey);
    setFeedbackMessage(null);

    try {
      await onSubmit(input);
      setFeedbackMessage({
        section: sectionKey,
        tone: "success",
        text: successMessage,
      });
      return true;
    } catch (error) {
      setFeedbackMessage({
        section: sectionKey,
        tone: "error",
        text: getErrorMessage(error, "No fue posible guardar los cambios."),
      });
      return false;
    } finally {
      setSavingSection(null);
    }
  }

  async function handleSaveHours(mode: "general" | "daily", hours = businessHours) {
    setHoursSaveMode(mode);
    await saveSettings(
      "hours",
      { catalogBusinessHours: hours },
      "Horarios actualizados.",
    );
  }

  async function handleApplyQuickSchedule() {
    const nextBusinessHours = businessHours.map((businessHour) =>
      businessHour.enabled
        ? {
            ...businessHour,
            opensAt: quickSchedule.opensAt,
            closesAt: quickSchedule.closesAt,
          }
        : businessHour,
    );

    setBusinessHours(nextBusinessHours);
    await handleSaveHours("general", nextBusinessHours);
  }

  async function handleStockBehaviorChange(
    nextBehavior: CatalogOutOfStockBehavior,
  ) {
    const previousBehavior = outOfStockBehavior;
    setOutOfStockBehavior(nextBehavior);

    const wasSaved = await saveSettings(
      "stock",
      { catalogOutOfStockBehavior: nextBehavior },
      "Visibilidad de stock actualizada.",
    );

    if (!wasSaved) {
      setOutOfStockBehavior(previousBehavior);
    }
  }

  async function handleShoppingToggle(nextValue: boolean) {
    const previousValue = shoppingEnabled;
    setShoppingEnabled(nextValue);

    const wasSaved = await saveSettings(
      "shopping",
      { catalogShoppingEnabled: nextValue },
      nextValue
        ? "Carrito de compras activado."
        : "Carrito de compras desactivado.",
    );

    if (!wasSaved) {
      setShoppingEnabled(previousValue);
    }
  }

  async function handleDeliveryToggle(
    field: "pickup" | "delivery",
    nextValue: boolean,
  ) {
    const previousPickupEnabled = pickupEnabled;
    const previousDeliveryEnabled = deliveryEnabled;
    const nextPickupEnabled = field === "pickup" ? nextValue : pickupEnabled;
    const nextDeliveryEnabled =
      field === "delivery" ? nextValue : deliveryEnabled;

    setPickupEnabled(nextPickupEnabled);
    setDeliveryEnabled(nextDeliveryEnabled);

    const wasSaved = await saveSettings(
      "delivery",
      {
        catalogPickupEnabled: nextPickupEnabled,
        catalogDeliveryEnabled: nextDeliveryEnabled,
        catalogDeliveryFee: deliveryFee,
      },
      "Métodos de entrega actualizados.",
    );

    if (!wasSaved) {
      setPickupEnabled(previousPickupEnabled);
      setDeliveryEnabled(previousDeliveryEnabled);
    }
  }

  async function handleSaveDeliveryFee() {
    await saveSettings(
      "delivery",
      { catalogDeliveryFee: deliveryFee },
      "Tarifa de domicilio actualizada.",
    );
  }

  async function handleSaveCatalogUrl() {
    const catalogSlug = extractCatalogSlug(catalogUrl);

    if (catalogSlug.length < 3) {
      setFeedbackMessage({
        tone: "error",
        text: "El enlace del catálogo debe tener al menos 3 caracteres.",
      });
      return;
    }

    const nextCatalogUrl = buildCatalogUrl(catalogSlug);
    setCatalogUrl(nextCatalogUrl);
    await saveSettings(
      "url",
      { catalogSlug },
      "URL del catálogo actualizada.",
    );
  }

  async function handleSaveManualPayment() {
    if (manualPaymentEnabled && !businessSettings?.catalogManualPaymentQrUrl) {
      setFeedbackMessage({
        tone: "error",
        text: "Sube primero la imagen del QR para activar este medio de pago.",
      });
      return;
    }

    await saveSettings(
      "payment",
      {
        catalogManualPaymentEnabled: manualPaymentEnabled,
        catalogManualPaymentHolder: manualPaymentHolder.trim() || null,
        catalogManualPaymentKey: manualPaymentKey.trim() || null,
      },
      manualPaymentEnabled
        ? "Pago manual con QR activado."
        : "Pago manual con QR desactivado.",
    );
  }

  async function handlePaymentQrUpload(file: File | undefined) {
    if (!file) return;
    setFeedbackMessage(null);
    try {
      await onPaymentQrUpload(file);
      setFeedbackMessage({ tone: "success", text: "Código QR actualizado." });
    } catch (error) {
      setFeedbackMessage({
        tone: "error",
        text: getErrorMessage(error, "No fue posible subir el código QR."),
      });
    }
  }

  const hoursFeedbackBanner = hoursFeedback && (
    <p
      className={hoursFeedback.tone === "success" ? styles.feedbackSuccess : styles.feedbackError}
      role={hoursFeedback.tone === "success" ? "status" : "alert"}
    >
      {hoursFeedback.text}
    </p>
  );

  return (
    <section className={styles.accordion}>
      <button
        aria-expanded={isOpen}
        className={styles.accordionSummary}
        type="button"
        onClick={() => setIsOpen((currentValue) => !currentValue)}
      >
        <SettingsAccordionHeading
          description="Pedidos, horarios, domicilios y medios de pago"
          icon={<Store />}
          title="Catálogo virtual"
        />
        {isOpen ? <ChevronUp /> : <ChevronDown />}
      </button>

      {isOpen ? (
        <div className={styles.accordionBody}>
          {errorMessage ? (
            <div className={styles.errorBanner}>
              <p>{errorMessage}</p>
              <button type="button" onClick={onRetry}>
                Reintentar
              </button>
            </div>
          ) : null}

          {!businessSettings && !isLoading ? (
            <p className={styles.emptyMessage}>
              Completa primero los datos del negocio para activar el catálogo.
            </p>
          ) : null}

          {ordersAllowed ? <section
            className={`${styles.shoppingToggleCard} ${
              shoppingEnabled ? styles.shoppingToggleCardActive : ""
            }`}
          >
            <span className={styles.shoppingToggleIcon}>
              <ShoppingCart aria-hidden="true" />
            </span>
            <span className={styles.shoppingToggleCopy}>
              <strong>Carrito de compras</strong>
              <small>
                {shoppingEnabled
                  ? "Tus clientes pueden agregar productos y crear pedidos desde el catálogo."
                  : "El catálogo funciona como vitrina: muestra productos y precios, sin permitir compras."}
              </small>
            </span>
            <label className={styles.shoppingToggleControl}>
              <span>{shoppingEnabled ? "Activado" : "Desactivado"}</span>
              <input
                aria-label="Activar carrito de compras"
                checked={shoppingEnabled}
                className={styles.toggleInput}
                disabled={isDisabled || savingSection === "shopping"}
                type="checkbox"
                onChange={(event) => {
                  void handleShoppingToggle(event.target.checked);
                }}
              />
            </label>
          </section> : <p className={styles.emptyMessage}>Tu catálogo está disponible como vitrina. El carrito, los pedidos y los medios de pago requieren el plan Pro.</p>}

          <div className={styles.innerAccordion}>
            <button
              aria-controls={openSections.hours ? hoursId : undefined}
              aria-expanded={openSections.hours}
              className={`${styles.innerSummary} ${styles.hoursSummary}`}
              type="button"
              onClick={() => toggleSection("hours")}
            >
              <span className={styles.summaryContent}>
                <Clock3 aria-hidden="true" />
                <span>Horarios de atención</span>
              </span>
              <span className={styles.hoursSummaryMeta}>
                <span className={styles.openDaysCount}>
                  {publishedOpenDays} {publishedOpenDays === 1 ? "día abierto" : "días abiertos"}
                </span>
                {openSections.hours ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
              </span>
            </button>

            {openSections.hours && (
              <div className={styles.hoursBody} id={hoursId}>
                <section className={styles.quickScheduleCard}>
                  <div className={styles.quickHeading}>
                    <span className={styles.calendarIcon}><CalendarDays aria-hidden="true" /></span>
                    <div>
                      <h3>Horario general</h3>
                      <p>Aplica la misma hora de apertura y cierre a los días seleccionados.</p>
                    </div>
                  </div>

                  <div className={styles.daySelection}>
                    <div className={styles.daySelectionHeading}>
                      <span>Días de atención</span>
                      <div aria-label="Atajos de selección" className={styles.dayPresets} role="group">
                        <button
                          disabled={hoursDisabled}
                          type="button"
                          onClick={() => setEnabledDays(weekdays.slice(0, 5).map(({ id }) => id))}
                        >
                          Lunes a viernes
                        </button>
                        <button
                          disabled={hoursDisabled}
                          type="button"
                          onClick={() => setEnabledDays(weekdays.map(({ id }) => id))}
                        >
                          Todos los días
                        </button>
                        <button disabled={hoursDisabled} type="button" onClick={() => setEnabledDays([])}>
                          Cerrar todos
                        </button>
                      </div>
                    </div>
                    <div aria-label="Días de atención" className={styles.quickDayPicker} role="group">
                      {weekdays.map((weekday, index) => (
                        <label className={styles.quickDay} key={weekday.id}>
                          <input
                            aria-label={weekday.label}
                            checked={businessHours[index].enabled}
                            disabled={hoursDisabled}
                            type="checkbox"
                            onChange={(event) => toggleBusinessDay(weekday.id, event.target.checked)}
                          />
                          <span>{weekday.label.slice(0, 3)}</span>
                          <Check aria-hidden="true" />
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className={styles.scheduleTimes}>
                    <div className={styles.timeField}>
                      <span><Sunrise aria-hidden="true" /> Apertura</span>
                      <TimePicker12Hour
                        ariaLabel="Hora de apertura para los días seleccionados"
                        disabled={hoursDisabled || openDays === 0}
                        value={quickSchedule.opensAt}
                        onChange={(opensAt) => setQuickSchedule((current) => ({ ...current, opensAt }))}
                      />
                    </div>
                    <div className={styles.timeField}>
                      <span><Sunset aria-hidden="true" /> Cierre</span>
                      <TimePicker12Hour
                        ariaLabel="Hora de cierre para los días seleccionados"
                        disabled={hoursDisabled || openDays === 0}
                        value={quickSchedule.closesAt}
                        onChange={(closesAt) => setQuickSchedule((current) => ({ ...current, closesAt }))}
                      />
                    </div>
                  </div>

                  <div className={styles.scheduleActions}>
                    <span>{openDays} {openDays === 1 ? "día seleccionado" : "días seleccionados"}</span>
                    <button
                      className={styles.scheduleSave}
                      disabled={hoursDisabled}
                      type="button"
                      onClick={() => { void handleApplyQuickSchedule(); }}
                    >
                      <Check aria-hidden="true" />
                      {savingSection === "hours" ? "Guardando…" : openDays === 0 ? "Guardar días cerrados" : "Guardar horario general"}
                    </button>
                  </div>
                  {hoursSaveMode === "general" && hoursFeedbackBanner}
                </section>

                <section className={styles.weekSchedule}>
                  <div className={styles.weekHeading}>
                    <h3>Horario por día</h3>
                    <p>Edita los días que tienen un horario diferente.</p>
                  </div>
                  <ul className={styles.weekList}>
                    {weekdays.map((weekday, index) => {
                      const businessHour = businessHours[index];
                      const isEditing = editingDay === weekday.id;
                      const editorId = `${hoursId}-${weekday.id}`;

                      return (
                        <li className={styles.weekDay} key={weekday.id}>
                          <div className={styles.weekDayRow}>
                            <strong>{weekday.label}</strong>
                            {businessHour.enabled ? (
                              <span className={styles.dayRange}>
                                {formatTime12Hour(businessHour.opensAt)} – {formatTime12Hour(businessHour.closesAt)}
                              </span>
                            ) : <span className={styles.dayClosed}>Cerrado</span>}
                            <button
                              aria-controls={isEditing ? editorId : undefined}
                              aria-expanded={isEditing}
                              aria-label={`${isEditing ? "Cerrar edición de" : "Editar horario de"} ${weekday.label}`}
                              className={styles.editDay}
                              type="button"
                              onClick={() => setEditingDay(isEditing ? null : weekday.id)}
                            >
                              {isEditing ? <ChevronUp aria-hidden="true" /> : <Pencil aria-hidden="true" />}
                              <span>{isEditing ? "Cerrar" : "Editar"}</span>
                            </button>
                          </div>
                          {isEditing && (
                            <div className={styles.dayEditor} id={editorId}>
                              <label className={styles.dayToggle}>
                                <input
                                  checked={businessHour.enabled}
                                  disabled={hoursDisabled}
                                  type="checkbox"
                                  onChange={(event) => toggleBusinessDay(weekday.id, event.target.checked)}
                                />
                                Atender el {weekday.label.toLowerCase()}
                              </label>
                              {businessHour.enabled && (
                                <div className={styles.scheduleTimes}>
                                  <div className={styles.timeField}>
                                    <span><Sunrise aria-hidden="true" /> Apertura</span>
                                    <TimePicker12Hour
                                      ariaLabel={`Hora de apertura ${weekday.label}`}
                                      disabled={hoursDisabled}
                                      value={businessHour.opensAt}
                                      onChange={(opensAt) => updateHour(weekday.id, { opensAt })}
                                    />
                                  </div>
                                  <div className={styles.timeField}>
                                    <span><Sunset aria-hidden="true" /> Cierre</span>
                                    <TimePicker12Hour
                                      ariaLabel={`Hora de cierre ${weekday.label}`}
                                      disabled={hoursDisabled}
                                      value={businessHour.closesAt}
                                      onChange={(closesAt) => updateHour(weekday.id, { closesAt })}
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <div className={styles.weekActions}>
                    <button
                      className={`${styles.scheduleSave} ${styles.saveDayChanges}`}
                      disabled={hoursDisabled}
                      type="button"
                      onClick={() => { void handleSaveHours("daily"); }}
                    >
                      <Save aria-hidden="true" />
                      {savingSection === "hours" ? "Guardando…" : "Guardar ajustes por día"}
                    </button>
                  </div>
                  {hoursSaveMode === "daily" && hoursFeedbackBanner}
                </section>
              </div>
            )}
          </div>

          <div className={styles.innerAccordion}>
            <button
              aria-expanded={openSections.stock}
              className={styles.innerSummary}
              type="button"
              onClick={() => toggleSection("stock")}
            >
              <span className={styles.summaryContent}>
                <Tag />
                <span>Productos sin stock</span>
              </span>
              {openSections.stock ? <ChevronUp /> : <ChevronDown />}
            </button>

            {openSections.stock ? (
              <div className={styles.radioGroup}>
                {stockOptions.map((option) => (
                  <label className={styles.radioRow} key={option.value}>
                    <input
                      checked={outOfStockBehavior === option.value}
                      disabled={isDisabled || savingSection === "stock"}
                      name="catalogOutOfStockBehavior"
                      type="radio"
                      value={option.value}
                      onChange={() => {
                        void handleStockBehaviorChange(option.value);
                      }}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            ) : null}
          </div>

          {ordersAllowed && (
          <div className={styles.innerAccordion}>
            <button
              aria-expanded={openSections.delivery}
              className={styles.innerSummary}
              type="button"
              onClick={() => toggleSection("delivery")}
            >
              <span className={styles.summaryContent}>
                <Truck />
                <span>Métodos de entrega</span>
              </span>
              {openSections.delivery ? <ChevronUp /> : <ChevronDown />}
            </button>

            {openSections.delivery ? (
              <div className={styles.deliveryList}>
                <label className={styles.deliveryRow}>
                  <span className={styles.deliveryLabel}>
                    <CarFront />
                    <span>Retiro en tienda</span>
                  </span>
                  <input
                    checked={pickupEnabled}
                    className={styles.toggleInput}
                    disabled={isDisabled || savingSection === "delivery"}
                    type="checkbox"
                    onChange={(event) => {
                      void handleDeliveryToggle(
                        "pickup",
                        event.target.checked,
                      );
                    }}
                  />
                </label>

                <label className={styles.deliveryRow}>
                  <span className={styles.deliveryLabel}>
                    <Store />
                    <span>Entrega a domicilio</span>
                  </span>
                  <input
                    checked={deliveryEnabled}
                    className={styles.toggleInput}
                    disabled={isDisabled || savingSection === "delivery"}
                    type="checkbox"
                    onChange={(event) => {
                      void handleDeliveryToggle(
                        "delivery",
                        event.target.checked,
                      );
                    }}
                  />
                </label>

                {deliveryEnabled ? (
                  <div className={styles.deliveryFeeCard}>
                    <div>
                      <strong>Recargo por domicilio</strong>
                      <p>
                        Se sumará automáticamente al total del cliente cuando
                        elija entrega a domicilio.
                      </p>
                    </div>
                    <label className={styles.deliveryFeeField}>
                      <span>Valor en {businessSettings?.currency ?? "COP"}</span>
                      <span className={styles.moneyInput}>
                        <span>$</span>
                        <input
                          aria-label="Recargo por domicilio"
                          disabled={isDisabled || savingSection === "delivery"}
                          min="0"
                          onChange={(event) =>
                            setDeliveryFee(
                              Math.max(Number(event.target.value) || 0, 0),
                            )
                          }
                          step="100"
                          type="number"
                          value={deliveryFee}
                        />
                      </span>
                    </label>
                    <button
                      className={styles.saveDeliveryFeeButton}
                      disabled={isDisabled || savingSection === "delivery"}
                      onClick={() => void handleSaveDeliveryFee()}
                      type="button"
                    >
                      {savingSection === "delivery"
                        ? "Guardando..."
                        : "Guardar tarifa"}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          )}

          {ordersAllowed && (
          <div className={styles.innerAccordion}>
            <button
              aria-expanded={openSections.payment}
              className={styles.innerSummary}
              type="button"
              onClick={() => toggleSection("payment")}
            >
              <span className={styles.summaryContent}>
                <CreditCard />
                <span>Pago manual con QR</span>
              </span>
              {openSections.payment ? <ChevronUp /> : <ChevronDown />}
            </button>

            {openSections.payment ? (
              <div className={styles.paymentSection}>
                <div className={styles.paymentIntro}>
                  <div>
                    <strong>Recibe pagos en tu DaviPlata</strong>
                    <p>
                      El cliente escanea el QR, adjunta su comprobante y tú
                      apruebas el pago antes de preparar el pedido.
                    </p>
                  </div>
                  <label className={styles.shoppingToggleControl}>
                    <span>{manualPaymentEnabled ? "Activado" : "Desactivado"}</span>
                    <input
                      checked={manualPaymentEnabled}
                      className={styles.toggleInput}
                      disabled={isDisabled || savingSection === "payment"}
                      type="checkbox"
                      onChange={(event) =>
                        setManualPaymentEnabled(event.target.checked)
                      }
                    />
                  </label>
                </div>

                <div className={styles.paymentGrid}>
                  <div className={styles.qrCard}>
                    {businessSettings?.catalogManualPaymentQrUrl ? (
                      <img
                        alt="Código QR configurado para pagos"
                        src={
                          resolveApiAssetUrl(
                            businessSettings.catalogManualPaymentQrUrl,
                          ) ?? undefined
                        }
                      />
                    ) : (
                      <span className={styles.qrPlaceholder}>
                        <QrCode aria-hidden="true" />
                        Aún no has subido el QR
                      </span>
                    )}
                    <label className={styles.uploadQrButton}>
                      {isPaymentQrUploading ? "Subiendo…" : "Subir o cambiar QR"}
                      <input
                        accept="image/jpeg,image/png,image/webp"
                        disabled={isDisabled || isPaymentQrUploading}
                        type="file"
                        onChange={(event) => {
                          void handlePaymentQrUpload(event.target.files?.[0]);
                          event.currentTarget.value = "";
                        }}
                      />
                    </label>
                    <small>PNG, JPG o WebP. No subas claves ni contraseñas.</small>
                  </div>

                  <div className={styles.paymentFields}>
                    <label>
                      <span>Nombre del titular</span>
                      <input
                        disabled={isDisabled || savingSection === "payment"}
                        maxLength={160}
                        placeholder="Nombre que verá el cliente"
                        value={manualPaymentHolder}
                        onChange={(event) =>
                          setManualPaymentHolder(event.target.value)
                        }
                      />
                    </label>
                    <label>
                      <span>Llave Bre-B o identificador de pago</span>
                      <input
                        disabled={isDisabled || savingSection === "payment"}
                        maxLength={120}
                        placeholder="Ejemplo: @PLATA..."
                        value={manualPaymentKey}
                        onChange={(event) =>
                          setManualPaymentKey(event.target.value)
                        }
                      />
                    </label>
                    <p className={styles.privacyNote}>
                      En el catálogo aparecerá enmascarada y el cliente podrá
                      revelarla solo si necesita copiarla.
                    </p>
                    <button
                      className={styles.primaryButton}
                      disabled={isDisabled || savingSection === "payment"}
                      type="button"
                      onClick={() => void handleSaveManualPayment()}
                    >
                      {savingSection === "payment"
                        ? "Guardando…"
                        : "Guardar medio de pago"}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
          )}

          <div className={styles.innerAccordion}>
            <button
              aria-expanded={openSections.url}
              className={styles.innerSummary}
              type="button"
              onClick={() => toggleSection("url")}
            >
              <span className={styles.summaryContent}>
                <Link2 />
                <span>URL del catálogo</span>
              </span>
              {openSections.url ? <ChevronUp /> : <ChevronDown />}
            </button>

            {openSections.url ? (
              <div className={styles.urlSection}>
                <label className={styles.urlField}>
                  <span>Modifica y comparte tu link</span>
                  <input
                    disabled={isDisabled || savingSection === "url"}
                    value={catalogUrl}
                    onChange={(event) => setCatalogUrl(event.target.value)}
                  />
                </label>
                <button
                  className={styles.primaryButton}
                  disabled={isDisabled || savingSection === "url"}
                  type="button"
                  onClick={() => {
                    void handleSaveCatalogUrl();
                  }}
                >
                  {savingSection === "url"
                    ? "Guardando..."
                    : "Guardar cambios"}
                </button>
              </div>
            ) : null}
          </div>

          {feedbackMessage && feedbackMessage.section !== "hours" ? (
            <p
              className={
                feedbackMessage.tone === "success"
                  ? styles.feedbackSuccess
                  : styles.feedbackError
              }
            >
              {feedbackMessage.text}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
