import { X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useDialogFocus } from "@/shared/hooks/use-dialog-focus";
import { joinClassNames } from "@/shared/utils/join-class-names";
import { ConfirmDialog } from "./ConfirmDialog";
import { ContextualSurfaceIcon } from "./ContextualSurfaceIcon";
import styles from "./SideDrawer.module.css";

type SideDrawerProps = {
  ariaLabel?: string;
  isOpen: boolean;
  isCloseDisabled?: boolean;
  title: string;
  description?: string;
  titleAccessory?: ReactNode;
  headerStatus?: ReactNode;
  navigation?: ReactNode;
  scrollKey?: string;
  footer?: ReactNode;
  children: ReactNode;
  closeButtonClassName?: string;
  closeButtonPlacement?: "start" | "end";
  closeContent?: ReactNode;
  closeLabel?: string;
  confirmClose?: boolean;
  confirmCloseDescription?: string;
  confirmCloseTitle?: string;
  className?: string;
  panelClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
  onClose: () => void;
};

export function SideDrawer({
  ariaLabel,
  isOpen,
  isCloseDisabled = false,
  title,
  description,
  titleAccessory,
  headerStatus,
  navigation,
  scrollKey,
  footer,
  children,
  closeButtonClassName,
  closeButtonPlacement = "end",
  closeContent,
  closeLabel = "Cerrar panel",
  confirmClose = false,
  confirmCloseDescription =
    "Si sales ahora, la información que estás registrando no se guardará.",
  confirmCloseTitle = "¿Descartar los cambios?",
  className,
  panelClassName,
  bodyClassName,
  footerClassName,
  onClose,
}: SideDrawerProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [isCloseConfirmationOpen, setCloseConfirmationOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setCloseConfirmationOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && scrollKey !== undefined) bodyRef.current?.scrollTo({ top: 0 });
  }, [isOpen, scrollKey]);

  const { panelRef, onKeyDown } = useDialogFocus<HTMLDivElement>(isOpen, requestClose);

  if (!isOpen) {
    return null;
  }

  function requestClose() {
    if (isCloseDisabled) {
      return;
    }

    if (confirmClose) {
      setCloseConfirmationOpen(true);
      return;
    }

    onClose();
  }

  function confirmCloseDrawer() {
    setCloseConfirmationOpen(false);
    onClose();
  }

  const closeButton = (
    <button
      aria-label={closeLabel}
      className={joinClassNames(styles.closeButton, closeButtonClassName)}
      disabled={isCloseDisabled}
      type="button"
      onClick={requestClose}
    >
      {closeContent ?? <X aria-hidden="true" />}
    </button>
  );

  return (
    <>
      <div
        className={joinClassNames(styles.backdrop, className)}
        role="presentation"
        onClick={requestClose}
      >
        <div
          aria-label={ariaLabel ?? title}
          aria-modal="true"
          className={joinClassNames(styles.drawer, panelClassName)}
          ref={panelRef}
          role="dialog"
          tabIndex={-1}
          onKeyDown={onKeyDown}
          onClick={(event) => event.stopPropagation()}
        >
          <div className={styles.chrome}>
            <div className={styles.header}>
              {closeButtonPlacement === "start" ? closeButton : null}

              {titleAccessory ? (
                <span className={styles.customTitleAccessory}>{titleAccessory}</span>
              ) : (
                <span className={styles.titleAccessory}>
                  <ContextualSurfaceIcon label={title} />
                </span>
              )}

              <div className={styles.headerCopy}>
                <div className={styles.titleRow}>
                  <h3 className={styles.title}>{title}</h3>
                  {headerStatus && <div className={styles.headerStatus}>{headerStatus}</div>}
                </div>
                {description ? (
                  <p className={styles.description}>{description}</p>
                ) : null}
              </div>

              {closeButtonPlacement === "end" ? closeButton : null}
            </div>
            {navigation && <div className={styles.navigation}>{navigation}</div>}
          </div>

          <div ref={bodyRef} className={joinClassNames(styles.body, bodyClassName)}>
            {children}
          </div>

          {footer ? (
            <div className={joinClassNames(styles.footer, footerClassName)}>
              {footer}
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        cancelLabel="Continuar editando"
        confirmLabel="Sí, salir"
        description={confirmCloseDescription}
        isOpen={isCloseConfirmationOpen}
        title={confirmCloseTitle}
        tone="warning"
        onCancel={() => setCloseConfirmationOpen(false)}
        onConfirm={confirmCloseDrawer}
      />
    </>
  );
}
