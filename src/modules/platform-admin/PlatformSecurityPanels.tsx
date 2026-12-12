import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppButton } from "@/shared/components/ui/AppButton";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { listPlatformSessions, revokePlatformSession } from "./platform-admin-api";
import styles from "./PlatformAdminPage.module.css";

export function PlatformSessions({ currentSession, onAccessChanged }: {
  currentSession: string;
  onAccessChanged: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const sessions = useQuery({ queryKey: ["platform-sessions", currentSession], queryFn: listPlatformSessions, enabled: open });
  const dateTime = new Intl.DateTimeFormat("es-CO", { dateStyle: "short", timeStyle: "short" });

  async function revoke(id: string) {
    setBusy(id);
    setError("");
    try {
      await revokePlatformSession(id);
      if (id === currentSession) await onAccessChanged();
      else await sessions.refetch();
    } catch (cause) {
      setError(getErrorMessage(cause, "No pudimos cerrar la sesión."));
    } finally {
      setBusy("");
    }
  }

  return (
    <details className={`${styles.card} ${styles.securitySessions}`} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Sesiones de superadministración</summary>
      {error && <p role="alert">{error}</p>}
      {sessions.isLoading && <p role="status">Cargando sesiones…</p>}
      {sessions.isError && <AppButton variant="secondary" onClick={() => void sessions.refetch()}>Reintentar cargar sesiones</AppButton>}
      {sessions.data && (
        <ul>
          {sessions.data.map(({ id, createdAt, expiresAt }) => (
            <li key={id}>
              <div>
                <strong>{id === currentSession ? "Sesión actual" : "Otra sesión"}</strong>
                <small>Inició {dateTime.format(new Date(createdAt))} · Vence {dateTime.format(new Date(expiresAt))}</small>
              </div>
              <AppButton variant="secondary" size="sm" disabled={Boolean(busy)} onClick={() => void revoke(id)}>
                {busy === id ? "Cerrando…" : id === currentSession ? "Cerrar sesión del panel" : "Revocar sesión"}
              </AppButton>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
