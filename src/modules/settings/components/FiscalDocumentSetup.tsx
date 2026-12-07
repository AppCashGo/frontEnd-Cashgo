import { useState } from "react";
import { FileText, Sparkles, Upload } from "lucide-react";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { emptyFiscalProfile, reviewFiscalDocument, type FiscalProfileDraft } from "@/modules/billing/services/alanube-connection-api";
import styles from "./ElectronicBillingSettingsPanel.module.css";

const fields = [
  { name: "nit", label: "NIT sin dígito de verificación", pattern: "[0-9]{3,20}" },
  { name: "verificationDigit", label: "Dígito de verificación", pattern: "[0-9]", maxLength: 1 },
  { name: "name", label: "Nombre legal según el RUT" },
  { name: "regimeCode", label: "Código de responsabilidad fiscal", placeholder: "p. ej., R-99-PN" },
  { name: "email", label: "Correo fiscal", type: "email" },
  { name: "address", label: "Dirección fiscal" },
  { name: "department", label: "Código de departamento", pattern: "[0-9]{2}", maxLength: 2 },
  { name: "city", label: "Código de municipio", pattern: "[0-9]{5}", maxLength: 5 },
] as const satisfies readonly { name: keyof FiscalProfileDraft; label: string; type?: string; pattern?: string; maxLength?: number; placeholder?: string }[];

type Kind = "rut" | "resolution";
type Props = {
  businessId: string;
  profile: FiscalProfileDraft;
  profileSelected: boolean;
  prefix: string | undefined;
  onProfileChange: (profile: FiscalProfileDraft) => void;
  onResolutionRead: (number: string | null | undefined, prefix: string | null | undefined) => void;
  onPrefixChange: (prefix: string) => void;
  onReadingChange: (reading: boolean) => void;
};

export function FiscalDocumentSetup({
  businessId, profile, profileSelected, prefix, onProfileChange, onResolutionRead, onPrefixChange, onReadingChange,
}: Props) {
  const [files, setFiles] = useState<Partial<Record<Kind, File>>>({});
  const [reading, setReading] = useState<Kind>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function selectFile(kind: Kind, file?: File) {
    setMessage("");
    if (file && (file.size > 5 * 1024 * 1024 || !/\.pdf$/i.test(file.name))) {
      setFiles((current) => ({ ...current, [kind]: undefined }));
      setError("Selecciona un PDF de máximo 5 MB.");
      return;
    }
    setFiles((current) => ({ ...current, [kind]: file }));
    setError("");
  }

  async function readDocument(kind: Kind) {
    const file = files[kind];
    if (!file || reading) return;
    setReading(kind);
    onReadingChange(true);
    setError("");
    setMessage("");
    try {
      const result = await reviewFiscalDocument(businessId, kind, file);
      if (kind === "resolution") {
        onResolutionRead(result.resolutionNumber, result.prefix);
      } else {
        const draft = { ...profile };
        for (const key of Object.keys(draft) as (keyof FiscalProfileDraft)[]) {
          const value = result[key];
          if (value) draft[key] = value;
        }
        onProfileChange(draft);
      }
      setMessage("Revisa los datos extraídos y completa los que falten antes de guardar.");
    } catch (error) {
      setError(getErrorMessage(error, "No pudimos leer el PDF. Puedes ingresar los datos manualmente."));
    } finally {
      setReading(undefined);
      onReadingChange(false);
    }
  }

  return (
    <section className={styles.documentSetup} aria-label="Asistente de configuración fiscal">
      <div className={styles.documentHeading}>
        <FileText aria-hidden="true" />
        <div>
          <h4>Documentos y datos fiscales</h4>
          <p>Usa los PDF para completar el formulario o ingresa los datos manualmente.</p>
        </div>
      </div>
      <details className={styles.guide}>
        <summary>Cómo obtener o actualizar tu resolución</summary>
        <ol>
          <li>En el portal de la DIAN, abre Numeración de facturación y descarga la resolución vigente. Solicita un rango si aún no tienes uno.</li>
          <li>En Facturando Electrónicamente, verifica que el rango esté asociado al software con el que vas a emitir.</li>
          <li>Revisa el prefijo y el número de resolución. Si ya facturabas con ese prefijo, verifica el último consecutivo aceptado.</li>
        </ol>
        <a href="https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/proceso-de-registro-y-habilitacion-como-facturador-electronico/" target="_blank" rel="noreferrer">Consultar guía de la DIAN</a>
      </details>
      <div className={styles.documentGrid}>
        {([["resolution", "Resolución DIAN"], ["rut", "Registro Único Tributario (RUT)"]] as const).map(([kind, label]) => (
          <div className={styles.documentTile} key={kind}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (!reading) selectFile(kind, event.dataTransfer.files[0]);
            }}>
            <label>
              <Upload aria-hidden="true" />
              <strong>{label}</strong>
              <small>Arrastra o selecciona un PDF de hasta 5 MB</small>
              <input type="file" accept=".pdf,application/pdf" disabled={Boolean(reading)}
                onChange={(event) => { selectFile(kind, event.target.files?.[0]); event.target.value = ""; }} />
            </label>
            {files[kind] && <p className={styles.fileName}>{files[kind]?.name}</p>}
            <AppButton type="button" variant="secondary" disabled={!files[kind] || Boolean(reading)}
              isLoading={reading === kind} startIcon={<Sparkles aria-hidden="true" />} onClick={() => void readDocument(kind)}>
              Leer {kind === "rut" ? "RUT" : "resolución"} con IA
            </AppButton>
          </div>
        ))}
      </div>
      <small>Al elegir «Leer con IA», el PDF se envía al servicio de lectura. Tú confirmas los datos antes de guardarlos.</small>
      {error && <FormValidationAlert message={error} />}
      {message && <p role="status" className={styles.notice}>{message}</p>}
      <label className={styles.field}>
        <span>Prefijo de la resolución</span>
        <input maxLength={4} pattern="[A-Za-z0-9]{0,4}" value={prefix ?? ""} placeholder="Se consulta con el número de resolución"
          onChange={(event) => onPrefixChange(event.target.value.toUpperCase())} />
        <small>CashGo verifica el prefijo contra la resolución vigente.</small>
      </label>
      <fieldset className={styles.fiscalFields} disabled={Boolean(reading)}>
        <legend>Datos del emisor</legend>
        <p>Completa esta sección si vas a registrar o actualizar la ficha fiscal del emisor.</p>
        <div className={styles.testBuyerFields}>
          {fields.map(({ name, label, ...field }) => (
            <label className={styles.field} key={name}>
              <span>{label}</span>
              <input {...field} required={profileSelected} value={profile[name]}
                onChange={(event) => onProfileChange({ ...profile, [name]: event.target.value })} />
            </label>
          ))}
          <label className={styles.field}>
            <span>Tipo de organización</span>
            <select required={profileSelected} value={profile.organizationType}
              onChange={(event) => onProfileChange({ ...profile, organizationType: event.target.value })}>
              <option value="">Seleccionar</option>
              <option value="1">Persona jurídica</option>
              <option value="2">Persona natural</option>
            </select>
          </label>
        </div>
        {profileSelected && <AppButton type="button" variant="secondary" onClick={() => onProfileChange({ ...emptyFiscalProfile })}>
          Descartar cambios del emisor
        </AppButton>}
      </fieldset>
    </section>
  );
}
