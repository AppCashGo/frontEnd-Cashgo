import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  Eye,
  Pencil,
  Upload,
  Trash2,
  CheckCircle,
  FileCheck,
  PackagePlus,
  Plus,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { AppButton } from "@/shared/components/ui/AppButton";
import { ModalShell } from "@/shared/components/ui/ModalShell";
import { useConfirmDialog } from "@/shared/hooks/use-confirm-dialog";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import {
  adminCommerceCatalog,
  downloadProof,
  formatMoney,
  purchaseLabels,
  reviewPurchase,
  saveMethod,
  savePackage,
  savePriceQr,
  type PriceQr,
  type InvoicePackage,
  type PaymentMethod,
  type Purchase,
} from "@/modules/plans/commerce-api";
import type { usePlatformPurchases } from "./use-platform-purchases";
import shared from "@/modules/plans/Commerce.module.css";
import page from "./PlatformAdminPage.module.css";
import styles from "./PlatformCommercePanel.module.css";

const blankMethod: Omit<PaymentMethod, "id"> = {
  name: "",
  holder: "",
  account: "",
  instructions: "",
  qrImageDataUrl: null,
  enabled: true,
};
const blankPackage: Omit<InvoicePackage, "id"> = {
  name: "",
  description: "",
  invoices: 25,
  price: 15000,
  startsOn: null,
  endsOn: null,
  enabled: true,
};

function QrImageField({
  image,
  title,
  disabled,
  onChange,
  onReadingChange,
  onRemove,
}: {
  image?: string | null;
  title: string;
  disabled: boolean;
  onChange: (image: string) => void;
  onReadingChange: (reading: boolean) => void;
  onRemove?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className={styles.qrField}>
      <input
        ref={input}
        className={styles.hiddenFile}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label={`Imagen del QR de ${title}`}
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (
            !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
            file.size > 2 * 1024 * 1024
          ) {
            setError("Selecciona una imagen PNG, JPG o WEBP de máximo 2 MB.");
            return;
          }
          setError("");
          onReadingChange(true);
          const reader = new FileReader();
          reader.onload = () => {
            onChange(String(reader.result));
            onReadingChange(false);
          };
          reader.onerror = () => {
            setError("No pudimos leer la imagen.");
            onReadingChange(false);
          };
          reader.readAsDataURL(file);
        }}
      />
      {image ? (
        <>
          <button
            type="button"
            className={styles.qrPreview}
            aria-label={`Ver QR de ${title}`}
            onClick={() => setPreviewOpen(true)}
          >
            <img src={image} alt={`Código QR de ${title}`} />
          </button>
          <div className={styles.qrToolbar}>
            <AppButton
              variant="secondary"
              size="sm"
              startIcon={<Eye size={17} />}
              onClick={() => setPreviewOpen(true)}
            >
              Ver imagen
            </AppButton>
            <AppButton
              variant="secondary"
              size="sm"
              startIcon={<Pencil size={16} />}
              disabled={disabled}
              onClick={() => input.current?.click()}
            >
              Editar
            </AppButton>
            {onRemove && (
              <AppButton
                variant="ghost"
                size="sm"
                startIcon={<Trash2 size={16} />}
                disabled={disabled}
                onClick={() => {
                  setError("");
                  onRemove();
                }}
              >
                Quitar
              </AppButton>
            )}
          </div>
          <ModalShell
            isOpen={previewOpen}
            ariaLabel={`Vista previa del QR de ${title}`}
            closeLabel="Cerrar vista previa"
            className={styles.qrModalBackdrop}
            panelClassName={styles.qrModal}
            onClose={() => setPreviewOpen(false)}
          >
            <div className={styles.qrModalHeading}>
              <h3>Código QR</h3>
              <p>{title}</p>
            </div>
            <div className={styles.qrModalImage}>
              <img src={image} alt={`QR de ${title} ampliado`} />
            </div>
          </ModalShell>
        </>
      ) : (
        <button
          type="button"
          className={styles.qrDropzone}
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          <span className={styles.qrEmptyIcon}>
            <QrCode size={30} />
          </span>
          <strong>Cargar imagen del QR</strong>
          <small>PNG, JPG o WEBP · máximo 2 MB</small>
          <span className={styles.qrUploadAction}>
            <Upload size={15} /> Seleccionar archivo
          </span>
        </button>
      )}
      {error && (
        <p role="alert" className={shared.error}>
          {error}
        </p>
      )}
    </div>
  );
}

function MethodEditor({
  method,
  onSaved,
  onCancel,
}: {
  method?: PaymentMethod;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState<Omit<PaymentMethod, "id">>(() =>
    method
      ? {
          name: method.name,
          holder: method.holder,
          account: method.account,
          instructions: method.instructions,
          qrImageDataUrl: method.qrImageDataUrl,
          enabled: method.enabled,
        }
      : blankMethod,
  );
  const [readingQr, setReadingQr] = useState(false);
  const save = useMutation({
    mutationFn: () => saveMethod(draft, method?.id),
    onSuccess: onSaved,
  });
  return (
    <form
      className={styles.editor}
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <div className={styles.methodHeading}>
        <div className={styles.methodIdentity}>
          <span className={styles.methodIcon}>
            <Banknote size={22} />
          </span>
          <div>
            <h3>{method ? method.name : "Nuevo método de pago"}</h3>
            <small>Datos de recaudo</small>
          </div>
        </div>
        <span className={styles.methodStatus} data-enabled={draft.enabled}>
          {draft.enabled ? "Activo" : "Desactivado"}
        </span>
      </div>
      <div className={styles.methodContent}>
        <div className={styles.methodFields}>
          <label>
            Nombre
            <input
              required
              maxLength={100}
              placeholder="Nequi Negocios / Bre-B"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            Titular o nombre comercial
            <input
              required
              maxLength={150}
              value={draft.holder}
              onChange={(e) => setDraft({ ...draft, holder: e.target.value })}
            />
          </label>
          <label>
            Llave Bre-B para copiar
            <input
              required={draft.enabled}
              placeholder="Escribe la llave completa, incluidos los ceros iniciales"
              maxLength={150}
              value={draft.account}
              onChange={(e) => setDraft({ ...draft, account: e.target.value })}
            />
          </label>
          <label>
            Instrucciones
            <textarea
              maxLength={500}
              rows={3}
              placeholder="Instrucciones para pagar con QR o llave Bre-B"
              value={draft.instructions}
              onChange={(e) =>
                setDraft({ ...draft, instructions: e.target.value })
              }
            />
          </label>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) =>
                setDraft({ ...draft, enabled: e.target.checked })
              }
            />
            Disponible para los negocios
          </label>
        </div>
        <div className={styles.qrEditor}>
          <span className={styles.qrLabel}>
            <QrCode size={19} /> QR de importe libre (opcional)
          </span>
          <QrImageField
            image={draft.qrImageDataUrl}
            title={draft.name || "método de pago"}
            disabled={readingQr || save.isPending}
            onChange={(image) =>
              setDraft((current) => ({ ...current, qrImageDataUrl: image }))
            }
            onReadingChange={setReadingQr}
            onRemove={() =>
              setDraft((current) => ({ ...current, qrImageDataUrl: null }))
            }
          />
          <small className={styles.qrHint}>
            Usa un QR que permita escribir cualquier valor. Se mostrará dentro
            del pago autenticado.
          </small>
        </div>
      </div>
      {save.isError && (
        <p role="alert" className={shared.error}>
          {getErrorMessage(save.error, "No pudimos guardar el método.")}
        </p>
      )}
      {save.isSuccess && <p className={styles.saved}>Método actualizado.</p>}
      <div className={styles.actions}>
        {onCancel && (
          <AppButton variant="secondary" onClick={onCancel}>
            Cancelar
          </AppButton>
        )}
        <AppButton
          type="submit"
          isLoading={save.isPending}
          disabled={readingQr || (draft.enabled && !draft.account.trim())}
        >
          Guardar método
        </AppButton>
      </div>
    </form>
  );
}

function PriceQrEditor({
  methodId,
  target,
  title,
  amount,
  current,
  onSaved,
}: {
  methodId: number;
  target: string;
  title: string;
  amount: number;
  current?: PriceQr;
  onSaved: () => void;
}) {
  const [image, setImage] = useState<string>();
  const [reading, setReading] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      savePriceQr(methodId, { target, amount, imageDataUrl: image! }),
    onSuccess: () => {
      setImage(undefined);
      onSaved();
    },
  });
  const obsolete = current && current.amount !== amount;
  const preview = image ?? current?.imageDataUrl;
  return (
    <div className={styles.priceQrCard}>
      <div className={styles.priceQrHeading}>
        <h3>{title}</h3>
        <strong>
          {formatMoney(amount)} <small>COP</small>
        </strong>
        <span
          className={styles.qrStatus}
          data-status={obsolete ? "outdated" : current ? "ready" : "empty"}
        >
          {obsolete
            ? `Actualizar · anterior ${formatMoney(current.amount)}`
            : current
              ? "QR configurado"
              : "Pendiente de configurar"}
        </span>
      </div>
      <QrImageField
        image={preview}
        title={title}
        disabled={reading || save.isPending}
        onChange={setImage}
        onReadingChange={setReading}
      />
      {save.isError && (
        <p role="alert" className={shared.error}>
          {getErrorMessage(save.error, "No pudimos guardar el QR.")}
        </p>
      )}
      {save.isSuccess && (
        <p role="status" className={styles.saved}>
          QR actualizado.
        </p>
      )}
      {image && (
        <div className={styles.qrToolbar}>
          <AppButton
            variant="secondary"
            size="sm"
            disabled={save.isPending}
            onClick={() => setImage(undefined)}
          >
            Cancelar cambio
          </AppButton>
          <AppButton
            disabled={reading}
            isLoading={save.isPending}
            onClick={() => save.mutate()}
          >
            Guardar QR
          </AppButton>
        </div>
      )}
    </div>
  );
}

function PackageEditor({
  pack,
  onSaved,
  onCancel,
}: {
  pack?: InvoicePackage;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState<Omit<InvoicePackage, "id">>(() =>
    pack
      ? {
          name: pack.name,
          description: pack.description,
          invoices: pack.invoices,
          price: pack.price,
          startsOn: pack.startsOn,
          endsOn: pack.endsOn,
          enabled: pack.enabled,
        }
      : blankPackage,
  );
  const save = useMutation({
    mutationFn: () => savePackage(draft, pack?.id),
    onSuccess: onSaved,
  });
  return (
    <form
      className={styles.editor}
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <h3>{pack ? pack.name : "Nuevo paquete"}</h3>
      <label>
        Nombre de la oferta
        <input
          required
          maxLength={100}
          placeholder="Impulso de facturación"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </label>
      <label>
        Descripción promocional
        <textarea
          maxLength={400}
          rows={3}
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
      </label>
      <div className={styles.twoFields}>
        <label>
          Facturas adicionales
          <input
            required
            type="number"
            min={1}
            max={1000}
            value={draft.invoices}
            onChange={(e) =>
              setDraft({ ...draft, invoices: Number(e.target.value) })
            }
          />
        </label>
        <label>
          Precio (COP)
          <input
            required
            type="number"
            min={1}
            max={100000000}
            value={draft.price}
            onChange={(e) =>
              setDraft({ ...draft, price: Number(e.target.value) })
            }
          />
        </label>
      </div>
      <div className={styles.twoFields}>
        <label>
          Publicar desde
          <input
            type="date"
            value={draft.startsOn ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, startsOn: e.target.value || null })
            }
          />
        </label>
        <label>
          Publicar hasta
          <input
            type="date"
            value={draft.endsOn ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, endsOn: e.target.value || null })
            }
          />
        </label>
      </div>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={draft.enabled}
          onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
        />{" "}
        Publicar oferta
      </label>
      {save.isError && (
        <p role="alert" className={shared.error}>
          {getErrorMessage(save.error, "No pudimos guardar el paquete.")}
        </p>
      )}
      {save.isSuccess && <p className={styles.saved}>Oferta actualizada.</p>}
      <div className={styles.actions}>
        {onCancel && (
          <AppButton variant="secondary" onClick={onCancel}>
            Cancelar
          </AppButton>
        )}
        <AppButton type="submit" isLoading={save.isPending}>
          Guardar paquete
        </AppButton>
      </div>
    </form>
  );
}

function PurchaseCard({
  purchase,
  onReviewed,
}: {
  purchase: Purchase;
  onReviewed: () => void;
}) {
  const [note, setNote] = useState("");
  const { confirm, confirmationDialog } = useConfirmDialog();
  const review = useMutation({
    mutationFn: (status: "APPROVED" | "REJECTED") =>
      reviewPurchase(purchase.id, status, note),
    onSuccess: onReviewed,
  });
  const proof = useMutation({
    mutationFn: () => downloadProof(purchase.id, true),
  });
  async function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      await confirm({
        title: "Confirmar pago recibido",
        description: `¿Verificaste la transferencia por ${formatMoney(purchase.amount)}? CashGo asignará la compra a ${purchase.businessName}.`,
        confirmLabel: "Aprobar pago",
      })
    )
      review.mutate("APPROVED");
  }
  return (
    <article className={styles.purchaseCard}>
      {confirmationDialog}
      <div className={styles.purchaseHeading}>
        <div>
          <small>
            Solicitud #{purchase.id} ·{" "}
            {new Date(purchase.createdAt).toLocaleString("es-CO")}
          </small>
          <h3>{purchase.businessName}</h3>
          {purchase.contactFirstName && (
            <span>
              {purchase.contactFirstName} {purchase.contactLastName}
            </span>
          )}
          <span>{purchase.contactEmail ?? purchase.userEmail}</span>
        </div>
        <span className={shared.status} data-status={purchase.status}>
          {purchaseLabels[purchase.status]}
        </span>
      </div>
      <div className={styles.purchaseAmount}>
        <div>
          <strong>{purchase.title}</strong>
          <small>
            {purchase.kind === "PACKAGE"
              ? `${purchase.invoices} facturas adicionales`
              : "Suscripción mensual"}
          </small>
        </div>
        <strong>{formatMoney(purchase.amount)}</strong>
      </div>
      <dl className={styles.paymentDetails}>
        <div>
          <dt>Método de pago</dt>
          <dd>{purchase.paymentSnapshot.name}</dd>
        </div>
        <div>
          <dt>Llave Bre-B</dt>
          <dd>
            {purchase.paymentSnapshot.account ||
              (purchase.paymentSnapshot.qrConfigured ? "QR de negocio" : "—")}
          </dd>
        </div>
      </dl>
      <AppButton
        variant="secondary"
        startIcon={<FileCheck size={16} />}
        isLoading={proof.isPending}
        onClick={() => proof.mutate()}
      >
        Descargar comprobante
      </AppButton>
      {proof.isError && (
        <p role="alert" className={shared.error}>
          {getErrorMessage(proof.error, "No pudimos abrir el comprobante.")}
        </p>
      )}
      {purchase.status === "PENDING" ? (
        <form onSubmit={approve} className={styles.review}>
          <label>
            Observación o motivo de rechazo
            <textarea
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {review.isError && (
            <p role="alert" className={shared.error}>
              {getErrorMessage(review.error, "No pudimos revisar el pago.")}
            </p>
          )}
          <div className={styles.actions}>
            <AppButton
              variant="danger"
              disabled={!note.trim() || review.isPending}
              onClick={() => review.mutate("REJECTED")}
            >
              Rechazar
            </AppButton>
            <AppButton
              variant="success"
              type="submit"
              isLoading={review.isPending}
              startIcon={<CheckCircle size={16} />}
            >
              Aprobar pago
            </AppButton>
          </div>
        </form>
      ) : (
        <p className={styles.reviewInfo}>
          {purchase.grantMonth && `Cupo asignado a ${purchase.grantMonth}. `}
          {purchase.reviewNote || "Revisión completada."}
        </p>
      )}
    </article>
  );
}

export function PlatformCommercePanel({
  userId,
  purchases,
}: {
  userId: string;
  purchases: ReturnType<typeof usePlatformPurchases>;
}) {
  const queryClient = useQueryClient();
  const catalog = useQuery({
    queryKey: ["platform-commerce-catalog", userId],
    queryFn: adminCommerceCatalog,
  });
  const [newMethod, setNewMethod] = useState(false);
  const [newPackage, setNewPackage] = useState(false);
  function refreshCatalog() {
    void catalog.refetch();
    void queryClient.invalidateQueries({ queryKey: ["business-commerce"] });
  }
  function refreshPurchases() {
    void purchases.refetch();
    for (const key of [
      "platform-invoice-quota",
      "platform-businesses",
      "business-plan",
      "business-commerce",
    ]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }
  return (
    <div className={styles.layout}>
      <section className={page.card}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>Comprobantes por revisar</h2>
            <p>
              Confirma que el dinero llegó a la cuenta antes de activar la
              compra.
            </p>
          </div>
          <AppButton
            size="sm"
            variant="secondary"
            startIcon={<RefreshCw size={16} />}
            onClick={() => void purchases.refetch()}
          >
            Actualizar
          </AppButton>
        </div>
        {purchases.isError ? (
          <p role="alert" className={shared.error}>
            No pudimos cargar los pagos.
          </p>
        ) : purchases.isLoading ? (
          <p>Cargando comprobantes…</p>
        ) : purchases.data?.pending.length ? (
          <div className={styles.grid}>
            {purchases.data.pending.map((purchase) => (
              <PurchaseCard
                key={purchase.id}
                purchase={purchase}
                onReviewed={refreshPurchases}
              />
            ))}
          </div>
        ) : (
          <p className={styles.empty}>No hay pagos pendientes de revisión.</p>
        )}
      </section>
      <section className={page.card}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>
              <Banknote size={21} /> Métodos de pago
            </h2>
            <p>
              Configura el QR de Nequi Negocios y su llave Bre-B para recibir
              pagos.
            </p>
          </div>
          <AppButton
            size="sm"
            startIcon={<Plus size={16} />}
            disabled={newMethod}
            onClick={() => setNewMethod(true)}
          >
            Nuevo método
          </AppButton>
        </div>
        {catalog.isError && (
          <p role="alert" className={shared.error}>
            No pudimos consultar la configuración.
          </p>
        )}
        <div className={styles.methodGrid}>
          {newMethod && (
            <MethodEditor
              onSaved={() => {
                setNewMethod(false);
                refreshCatalog();
              }}
              onCancel={() => setNewMethod(false)}
            />
          )}
          {catalog.data?.methods.map((method) => (
            <MethodEditor
              key={method.id}
              method={method}
              onSaved={refreshCatalog}
            />
          ))}
          {!newMethod && !catalog.data?.methods.length && (
            <p className={styles.empty}>Agrega tu primer método de pago.</p>
          )}
        </div>
      </section>
      <section className={page.card}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>
              <QrCode size={21} /> QR por precio
            </h2>
            <p>
              Sube un QR con el importe exacto de cada oferta. CashGo elige
              automáticamente el precio vigente al iniciar el pago. Si cambias
              un precio, actualiza su QR.
            </p>
            <p>
              Cuando una oferta aún no tenga QR propio, se utilizará el QR de
              importe libre del método, si está configurado.
            </p>
          </div>
        </div>
        {catalog.data?.methods.map((method) => {
          const targets = [
            ...catalog.data!.offers.flatMap((offer) => {
              const title = offer.code === "BASIC" ? "Plan Básico" : "Plan Pro";
              return [
                {
                  target: `${offer.code}:REGULAR`,
                  title: `${title} · Precio habitual`,
                  amount: offer.monthlyPrice,
                },
                {
                  target: `${offer.code}:INTRO`,
                  title: `${title} · Promoción (${offer.introductoryMonths} meses)`,
                  amount: offer.introductoryPrice,
                },
              ];
            }),
            ...catalog.data!.packages.map((pack) => ({
              target: `PACKAGE:${pack.id}`,
              title: pack.name,
              amount: pack.price,
            })),
          ];
          return (
            <div className={styles.qrGroup} key={method.id}>
              <h3>{method.name}</h3>
              <div className={styles.priceQrGrid}>
                {targets.map(({ target, title, amount }) =>
                  amount === null ? null : (
                    <PriceQrEditor
                      key={`${method.id}-${target}-${amount}`}
                      methodId={method.id}
                      target={target}
                      title={title}
                      amount={amount}
                      current={catalog.data?.priceQrs.find(
                        (qr) =>
                          qr.methodId === method.id && qr.target === target,
                      )}
                      onSaved={refreshCatalog}
                    />
                  ),
                )}
              </div>
            </div>
          );
        })}
      </section>
      <section className={page.card}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>
              <PackagePlus size={21} /> Paquetes y promociones
            </h2>
            <p>
              Publica ofertas de facturas adicionales en la pantalla Mi plan.
            </p>
          </div>
          <AppButton
            size="sm"
            startIcon={<Plus size={16} />}
            disabled={newPackage}
            onClick={() => setNewPackage(true)}
          >
            Nuevo paquete
          </AppButton>
        </div>
        <div className={styles.grid}>
          {newPackage && (
            <PackageEditor
              onSaved={() => {
                setNewPackage(false);
                refreshCatalog();
              }}
              onCancel={() => setNewPackage(false)}
            />
          )}
          {catalog.data?.packages.map((pack) => (
            <PackageEditor key={pack.id} pack={pack} onSaved={refreshCatalog} />
          ))}
          {!newPackage && !catalog.data?.packages.length && (
            <p className={styles.empty}>
              Crea una oferta de facturas adicionales.
            </p>
          )}
        </div>
      </section>
      <section className={page.card}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>Historial de pagos</h2>
            <p>Últimas 100 solicitudes revisadas.</p>
          </div>
        </div>
        {purchases.data?.recent.length ? (
          <div className={styles.grid}>
            {purchases.data.recent.map((purchase) => (
              <PurchaseCard
                key={purchase.id}
                purchase={purchase}
                onReviewed={refreshPurchases}
              />
            ))}
          </div>
        ) : (
          <p className={styles.empty}>Todavía no hay pagos revisados.</p>
        )}
      </section>
    </div>
  );
}
