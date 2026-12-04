import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { KeyRound, Link2Off, ShieldCheck } from "lucide-react";
import { acceptEmployeeInvitation } from "@/modules/auth/services/auth-api";
import { AccessPasswordField } from "@/modules/auth/components/AccessPasswordField";
import { PublicAccessLayout } from "@/shared/components/layout/PublicAccessLayout";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "@/modules/auth/components/LoginForm.module.css";

export function EmployeeInvitationPage() {
  const token = useLocation().hash.slice(1);
  const validToken = /^[a-f0-9]{64}$/.test(token);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const invitation = useMutation({
    mutationFn: acceptEmployeeInvitation,
    gcTime: 0,
    onSuccess: () => {
      setPassword("");
      setConfirmation("");
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validToken || invitation.isPending) return;
    setMismatch(password !== confirmation);
    if (password === confirmation) invitation.mutate({ token, password });
  }

  return (
    <PublicAccessLayout>
      <section className={styles.card}>
        <header className={styles.header}>
          <span className={styles.stageIcon}>
            {invitation.isSuccess ? <ShieldCheck aria-hidden="true" /> : validToken ? <KeyRound aria-hidden="true" /> : <Link2Off aria-hidden="true" />}
          </span>
          <h1 className={styles.title} aria-live="polite">{invitation.isSuccess ? "Tu acceso está listo" : "Activa tu acceso a CashGo"}</h1>
          <p className={styles.description}>
            {invitation.isSuccess
              ? `Ingresa con ${invitation.data.email} y la contraseña que acabas de crear.`
              : "Crea una contraseña para acceder a tu equipo en CashGo."}
          </p>
        </header>
        {invitation.isSuccess ? (
          <Link className={styles.primaryButton} to="/auth?method=password">Iniciar sesión</Link>
        ) : validToken ? (
          <form className={styles.form} onSubmit={submit}>
            <AccessPasswordField
              label="Contraseña"
              showLabel="Mostrar contraseña"
              hideLabel="Ocultar contraseña"
              value={password}
              minLength={8}
              disabled={invitation.isPending}
              onChange={(value) => { setPassword(value); setMismatch(false); }}
            />
            <AccessPasswordField
              label="Repite la contraseña"
              showLabel="Mostrar confirmación de contraseña"
              hideLabel="Ocultar confirmación de contraseña"
              value={confirmation}
              minLength={8}
              disabled={invitation.isPending}
              onChange={(value) => { setConfirmation(value); setMismatch(false); }}
            />
            {mismatch || invitation.error ? (
              <p role="alert" className={styles.errorBanner}>
                {mismatch ? "Las contraseñas deben coincidir." : getErrorMessage(invitation.error, "No se pudo activar el acceso. Pide una nueva invitación.")}
              </p>
            ) : null}
            <button className={styles.primaryButton} type="submit" disabled={invitation.isPending}>
              {invitation.isPending ? "Activando…" : "Crear contraseña y activar acceso"}
            </button>
          </form>
        ) : (
          <>
            <p className={styles.errorBanner} role="alert">La invitación no es válida. Pide una nueva al propietario.</p>
            <Link className={styles.inlineAction} to="/auth?method=password">Volver a iniciar sesión</Link>
          </>
        )}
      </section>
    </PublicAccessLayout>
  );
}
