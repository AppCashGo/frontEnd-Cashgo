import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  QrCode,
  CheckCircle2,
  Copy,
  Download,
  FileUp,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { AppDrawer } from "@/shared/components/ui/AppDrawer";
import { AppButton } from "@/shared/components/ui/AppButton";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import {
  formatMoney,
  getPaymentDetails,
  submitPurchase,
  type CheckoutTarget,
  type PaymentMethodOption,
} from "./commerce-api";
import styles from "./Commerce.module.css";

function fileBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function CommerceCheckout({
  target,
  methods,
  onClose,
  onSubmitted,
}: {
  target: CheckoutTarget;
  methods: PaymentMethodOption[];
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const user = useAuthSessionStore((state) => state.user);
  const nameParts = user?.name.trim().split(/\s+/) ?? [];
  const [contactFirstName, setContactFirstName] = useState(nameParts[0] ?? "");
  const [contactLastName, setContactLastName] = useState(
    nameParts.slice(1).join(" "),
  );
  const [contactEmail, setContactEmail] = useState(user?.email ?? "");
  const [contactConfirmed, setContactConfirmed] = useState(false);
  const [methodId, setMethodId] = useState(methods[0]?.id ?? 0);
  const [file, setFile] = useState<File>();
  const [fileError, setFileError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);
  const method = methods.find((item) => item.id === methodId) ?? methods[0];
  const detailsRequest = useMutation({
    mutationFn: () =>
      getPaymentDetails({
        contactFirstName: contactFirstName.trim(),
        contactLastName: contactLastName.trim(),
        contactEmail: contactEmail.trim(),
        kind: target.kind,
        planCode: target.planCode,
        packageId: target.packageId,
        amount: target.amount,
        paymentMethodId: method?.id ?? 0,
      }),
    gcTime: 0,
  });
  const account =
    method && detailsRequest.data?.id === method.id
      ? detailsRequest.data
      : undefined;
  const submit = useMutation({
    mutationFn: async () => {
      if (!contactConfirmed || !file || !account)
        throw new Error(
          "Confirma tus datos, selecciona un método y adjunta tu comprobante.",
        );
      return submitPurchase({
        contactFirstName: contactFirstName.trim(),
        contactLastName: contactLastName.trim(),
        contactEmail: contactEmail.trim(),
        kind: target.kind,
        planCode: target.planCode,
        packageId: target.packageId,
        amount: target.amount,
        paymentMethodId: account.id,
        proofName: file.name,
        proofBase64: await fileBase64(file),
      });
    },
    onSuccess: onSubmitted,
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (contactConfirmed && confirmed && file && account) submit.mutate();
  }
  return (
    <AppDrawer
      isOpen
      size="lg"
      title={contactConfirmed ? "Realiza tu pago" : "Actualiza tus datos"}
      description={
        contactConfirmed
          ? "Pago mediante QR o llave Bre-B"
          : "Confirma tu información para continuar con la compra"
      }
      onClose={submit.isPending ? () => {} : onClose}
    >
      {submit.isSuccess ? (
        <div className={styles.successState}>
          <CheckCircle2 size={44} />
          <h2>¡Comprobante recibido!</h2>
          <p>
            Revisaremos el pago y recibirás una notificación cuando se confirme.
          </p>
          <AppButton onClick={onClose}>Entendido</AppButton>
        </div>
      ) : !contactConfirmed ? (
        <form
          className={styles.contactForm}
          onSubmit={(event) => {
            event.preventDefault();
            if (
              contactFirstName.trim() &&
              contactLastName.trim() &&
              contactEmail.trim()
            ) {
              setContactConfirmed(true);
            }
          }}
        >
          <section className={styles.checkoutTotal}>
            <div>
              <span>Tu compra</span>
              <h2>{target.title}</h2>
            </div>
            <strong>{formatMoney(target.amount)}</strong>
          </section>
          <div className={styles.contactIntro}>
            <UserRound size={22} aria-hidden="true" />
            <p>
              Estos datos nos permiten identificar al titular de la compra y
              contactarte sobre tu pago.
            </p>
          </div>
          <label>
            Nombres
            <input
              autoComplete="given-name"
              required
              maxLength={120}
              value={contactFirstName}
              onChange={(event) => setContactFirstName(event.target.value)}
            />
          </label>
          <label>
            Apellidos
            <input
              autoComplete="family-name"
              required
              maxLength={120}
              value={contactLastName}
              onChange={(event) => setContactLastName(event.target.value)}
            />
          </label>
          <label>
            Correo electrónico
            <input
              autoComplete="email"
              type="email"
              required
              maxLength={191}
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
            />
          </label>
          <AppButton
            fullWidth
            type="submit"
            disabled={
              !contactFirstName.trim() ||
              !contactLastName.trim() ||
              !contactEmail.trim()
            }
          >
            Confirmar datos y continuar
          </AppButton>
        </form>
      ) : (
        <form className={styles.checkout} onSubmit={handleSubmit}>
          <section className={styles.checkoutTotal}>
            <div>
              <span>Tu compra</span>
              <h2>{target.title}</h2>
            </div>
            <strong>{formatMoney(target.amount)}</strong>
          </section>
          <section className={styles.contactSummary}>
            <div>
              <CheckCircle2 size={18} aria-hidden="true" />
              <strong>Datos confirmados</strong>
            </div>
            <p>
              {contactFirstName} {contactLastName} · {contactEmail}
            </p>
            <AppButton
              variant="secondary"
              size="sm"
              disabled={detailsRequest.isPending || submit.isPending}
              onClick={() => {
                setConfirmed(false);
                detailsRequest.reset();
                setContactConfirmed(false);
              }}
            >
              Editar datos
            </AppButton>
          </section>
          <section>
            <h3>1. Paga con QR o llave Bre-B</h3>
            {methods.length === 1 ? (
              <div className={styles.methodOption} data-selected="true">
                <QrCode size={22} />
                <strong>{methods[0].name}</strong>
              </div>
            ) : methods.length > 1 ? (
              <div className={styles.methodOptions}>
                {methods.map((item) => (
                  <label
                    key={item.id}
                    className={styles.methodOption}
                    data-selected={item.id === method?.id}
                  >
                    <input
                      type="radio"
                      name="payment-method"
                      checked={method?.id === item.id}
                      disabled={detailsRequest.isPending || submit.isPending}
                      onChange={() => {
                        setMethodId(item.id);
                        detailsRequest.reset();
                        setConfirmed(false);
                        setCopied(false);
                        setFile(undefined);
                      }}
                    />
                    <QrCode size={22} />
                    <strong>{item.name}</strong>
                  </label>
                ))}
              </div>
            ) : (
              <p className={styles.statusBox}>
                CashGo aún no tiene habilitado su QR y llave Bre-B. Consulta con
                administración.
              </p>
            )}
            {method && !account && (
              <div className={styles.accountDetails}>
                <small>
                  El QR y la llave se muestran de forma privada al iniciar el
                  pago.
                </small>
                <AppButton
                  variant="secondary"
                  startIcon={<ShieldCheck size={16} />}
                  isLoading={detailsRequest.isPending}
                  onClick={() => detailsRequest.mutate()}
                >
                  Ver QR y llave
                </AppButton>
                {detailsRequest.isError && (
                  <p role="alert" className={styles.error}>
                    {getErrorMessage(
                      detailsRequest.error,
                      "No pudimos consultar los datos de pago.",
                    )}
                  </p>
                )}
              </div>
            )}
            {account && (
              <div className={styles.accountDetails}>
                <small>Titular de la cuenta</small>
                <strong>{account.holder}</strong>
                {account.qrImageDataUrl && (
                  <div className={styles.paymentQr}>
                    <img
                      src={account.qrImageDataUrl}
                      alt="Código QR de pago del negocio"
                    />
                    <strong>Escanea o guarda el QR</strong>
                    <p>
                      Abre la app de tu entidad financiera y paga exactamente{" "}
                      {formatMoney(target.amount)} COP.
                    </p>
                    <a
                      className={styles.qrDownload}
                      href={account.qrImageDataUrl}
                      download={`cashgo-qr.${account.qrImageDataUrl.startsWith("data:image/jpeg") ? "jpg" : account.qrImageDataUrl.startsWith("data:image/webp") ? "webp" : "png"}`}
                    >
                      <Download size={16} /> Guardar QR
                    </a>
                  </div>
                )}
                {account.account && (
                  <>
                    <small>Llave Bre-B</small>
                    <div className={styles.copyRow}>
                      <strong>{account.account}</strong>
                      <AppButton
                        variant="secondary"
                        size="sm"
                        startIcon={<Copy size={15} />}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              account.account,
                            );
                            setCopied(true);
                          } catch {
                            setCopied(false);
                          }
                        }}
                      >
                        {copied ? "Llave copiada" : "Copiar llave"}
                      </AppButton>
                    </div>
                  </>
                )}
                {account.instructions && <p>{account.instructions}</p>}
              </div>
            )}
          </section>
          <section>
            <h3>2. Sube tu comprobante</h3>
            <p>
              Realiza una transferencia por {formatMoney(target.amount)} COP y
              adjunta el soporte.
            </p>
            <label className={styles.upload}>
              <FileUp size={25} />
              <strong>{file?.name ?? "Selecciona tu comprobante"}</strong>
              <small>PDF, PNG o JPG · hasta 2 MB</small>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                aria-label="Comprobante de pago"
                disabled={!account || submit.isPending}
                onChange={(event) => {
                  const selected = event.target.files?.[0];
                  if (
                    selected &&
                    (!["application/pdf", "image/png", "image/jpeg"].includes(
                      selected.type,
                    ) ||
                      selected.size > 2 * 1024 * 1024)
                  ) {
                    setFileError(
                      "Selecciona un PDF, PNG o JPG de máximo 2 MB.",
                    );
                    setFile(undefined);
                    return;
                  }
                  setFileError("");
                  setFile(selected);
                }}
              />
            </label>
            {fileError && (
              <p role="alert" className={styles.error}>
                {fileError}
              </p>
            )}
          </section>
          <div className={styles.secureNote}>
            <ShieldCheck size={21} />
            <span>
              {target.kind === "PACKAGE"
                ? "Las facturas adicionales se asignan al mes de aprobación y requieren un plan con facturación activo."
                : "Tu plan se activará después de verificar el pago. La renovación del mismo plan extiende un mes adicional; un cambio de plan inicia una nueva vigencia."}
            </span>
          </div>
          <label className={styles.confirm}>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={!account || submit.isPending}
              onChange={(event) => setConfirmed(event.target.checked)}
            />{" "}
            Confirmo que realicé la transferencia por el valor indicado.
          </label>
          {submit.isError && (
            <p className={styles.error} role="alert">
              {getErrorMessage(
                submit.error,
                "No pudimos enviar el comprobante.",
              )}
            </p>
          )}
          <AppButton
            fullWidth
            type="submit"
            disabled={!contactConfirmed || !confirmed || !file || !account}
            isLoading={submit.isPending}
          >
            Enviar comprobante
          </AppButton>
        </form>
      )}
    </AppDrawer>
  );
}
