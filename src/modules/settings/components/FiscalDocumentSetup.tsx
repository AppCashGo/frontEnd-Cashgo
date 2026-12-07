import { useState } from "react";
import { FileCheck2, FileText, Info, Sparkles, Upload, X } from "lucide-react";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { emptyFiscalProfile, reviewRut, type FiscalProfileDraft } from "@/modules/billing/services/alanube-connection-api";
import styles from "./ElectronicBillingSettingsPanel.module.css";

const fields = [
  { name: "nit", label: "NIT sin dígito de verificación", pattern: "[0-9]{3,20}" },
  { name: "verificationDigit", label: "Dígito de verificación", pattern: "[0-9]", maxLength: 1 },
  { name: "name", label: "Nombre legal según el RUT" },
  { name: "email", label: "Correo fiscal", type: "email" },
  { name: "address", label: "Dirección fiscal" },
  { name: "department", label: "Código de departamento", pattern: "[0-9]{2}", maxLength: 2 },
  { name: "city", label: "Código de municipio", pattern: "[0-9]{5}", maxLength: 5 },
] as const satisfies readonly { name: keyof FiscalProfileDraft; label: string; type?: string; pattern?: string; maxLength?: number; placeholder?: string }[];

const responsibilityPattern = "(?:R-99-PN|O-(?:13|15|23|47)(?:;O-(?:13|15|23|47))*;?)";

type Props = {
  businessId: string;
  profile: FiscalProfileDraft;
  profileSelected: boolean;
  onProfileChange: (profile: FiscalProfileDraft) => void;
  onReadingChange: (reading: boolean) => void;
};

export function FiscalDocumentSetup({
  businessId, profile, profileSelected, onProfileChange, onReadingChange,
}: Props) {
  const [file, setFile] = useState<File>();
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function selectFile(file?: File) {
    setMessage("");
    if (file && (file.size > 5 * 1024 * 1024 || !/\.pdf$/i.test(file.name))) {
      setFile(undefined);
      setError("Selecciona un PDF de máximo 5 MB.");
      return;
    }
    setFile(file);
    setError("");
  }

  async function readDocument() {
    if (!file || reading) return;
    setReading(true);
    onReadingChange(true);
    setError("");
    setMessage("");
    try {
      const result = await reviewRut(businessId, file);
      const draft = { ...profile, regimeCode: "" };
      for (const key of Object.keys(draft) as (keyof FiscalProfileDraft)[]) {
        const value = result[key];
        if (value && (key !== "regimeCode" || new RegExp(`^${responsibilityPattern}$`).test(value))) {
          draft[key] = value;
        }
      }
      onProfileChange(draft);
      setMessage(!draft.regimeCode
        ? "Revisa la responsabilidad fiscal en la casilla 53 del RUT y completa los datos que falten."
        : "Revisa los datos extraídos y completa los que falten antes de guardar.");
    } catch (error) {
      setError(getErrorMessage(error, "No pudimos leer el PDF. Puedes ingresar los datos manualmente."));
    } finally {
      setReading(false);
      onReadingChange(false);
    }
  }

  return (
    <section className={styles.documentSetup} aria-label="Asistente de configuración fiscal">
      <div className={styles.documentHeading}>
        <FileText aria-hidden="true" />
        <div>
          <h4>RUT y datos fiscales</h4>
          <p>Lee el RUT en PDF para completar la ficha del emisor o ingresa los datos manualmente.</p>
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
      <div className={styles.documentTile}
        data-dragging={dragging || undefined}
        onDragOver={(event) => {
          event.preventDefault();
          if (!reading && event.dataTransfer.types.includes("Files")) {
            event.dataTransfer.dropEffect = "copy";
            setDragging(true);
          }
        }}
        onDragLeave={(event) => {
          if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget as Node)) {
            setDragging(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!reading) selectFile(event.dataTransfer.files[0]);
        }}>
        <label className={styles.filePicker} data-disabled={reading || undefined}>
          <span className={styles.fileIcon}>{file ? <FileCheck2 aria-hidden="true" /> : <Upload aria-hidden="true" />}</span>
          <span className={styles.fileCopy}>
            <strong>Registro Único Tributario (RUT)</strong>
            <small className={file ? styles.fileName : undefined}>
              {file ? file.name : "Arrastra tu PDF aquí · Hasta 5 MB"}
            </small>
          </span>
          <span className={styles.filePickerAction} aria-hidden="true">{file ? "Cambiar PDF" : "Elegir PDF"}</span>
          <input className={styles.fileInput} type="file" accept=".pdf,application/pdf" disabled={reading}
            aria-label="Registro Único Tributario (RUT)"
            onChange={(event) => { if (event.target.files?.[0]) selectFile(event.target.files[0]); event.target.value = ""; }} />
        </label>
        {file && (
          <div className={styles.fileActions}>
            <AppButton type="button" variant="secondary" disabled={reading} startIcon={<X aria-hidden="true" />}
              onClick={() => selectFile()}>Quitar PDF</AppButton>
            <AppButton type="button" isLoading={reading} startIcon={<Sparkles aria-hidden="true" />}
              onClick={() => void readDocument()}>Leer RUT con IA</AppButton>
          </div>
        )}
      </div>
      <small>Al elegir «Leer con IA», el PDF se envía al servicio de lectura. Tú confirmas los datos antes de guardarlos.</small>
      {error && <FormValidationAlert message={error} />}
      {message && <p role="status" className={styles.notice}>{message}</p>}
      <fieldset className={styles.fiscalFields} disabled={reading}>
        <legend>Datos del emisor</legend>
        <p>Completa esta sección si vas a registrar o actualizar la ficha fiscal del emisor.</p>
        <div className={styles.fiscalGrid}>
          {fields.map(({ name, label, ...field }) => (
            <label className={styles.field} key={name}>
              <span>{label}</span>
              <input {...field} required={profileSelected} value={profile[name]}
                onChange={(event) => onProfileChange({ ...profile, [name]: event.target.value })} />
            </label>
          ))}
          <label className={styles.field}>
            <span>Responsabilidad fiscal</span>
            <input required={profileSelected} value={profile.regimeCode} list="invoice-responsibility-codes"
              pattern={responsibilityPattern} maxLength={48}
              onChange={(event) => onProfileChange({ ...profile, regimeCode: event.target.value.toUpperCase() })} />
          </label>
          <datalist id="invoice-responsibility-codes">
            <option value="O-13">Gran contribuyente</option>
            <option value="O-15">Autorretenedor</option>
            <option value="O-23">Agente de retención de IVA</option>
            <option value="O-47">Régimen Simple de Tributación</option>
            <option value="R-99-PN">No aplica ninguna de las anteriores</option>
          </datalist>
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
        <details className={styles.responsibilityHelp}>
          <summary><Info aria-hidden="true" /> Ayuda con el código fiscal</summary>
          <p>Consulta la casilla 53 del RUT. Usa <strong>R-99-PN</strong> si no figura 13, 15, 23 ni 47. Separa varios códigos con punto y coma. El 49 corresponde al IVA.</p>
        </details>
        {profileSelected && <AppButton type="button" variant="secondary" onClick={() => onProfileChange({ ...emptyFiscalProfile })}>
          Descartar cambios del emisor
        </AppButton>}
      </fieldset>
    </section>
  );
}
