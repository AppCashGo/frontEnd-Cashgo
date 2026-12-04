import { X } from "lucide-react";
import type { ReactNode } from "react";
import { useDialogFocus } from "@/shared/hooks/use-dialog-focus";
import { joinClassNames } from "@/shared/utils/join-class-names";
import styles from "./ModalShell.module.css";

type ModalShellProps = {
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  children: ReactNode;
  className?: string;
  closeButtonClassName?: string;
  closeContent?: ReactNode;
  closeLabel?: string;
  isOpen: boolean;
  isCloseDisabled?: boolean;
  panelClassName?: string;
  showCloseButton?: boolean;
  onClose: () => void;
};

export function ModalShell({
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  children,
  className,
  closeButtonClassName,
  closeContent,
  closeLabel = "Cerrar",
  isOpen,
  isCloseDisabled = false,
  panelClassName,
  showCloseButton = true,
  onClose,
}: ModalShellProps) {
  function requestClose() {
    if (!isCloseDisabled) onClose();
  }

  const { panelRef, onKeyDown } = useDialogFocus<HTMLElement>(isOpen, requestClose);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className={joinClassNames(styles.backdrop, className)}
      role="presentation"
      onClick={requestClose}
    >
      <section
        aria-describedby={ariaDescribedBy}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-modal="true"
        className={joinClassNames(styles.panel, panelClassName)}
        ref={panelRef}
        role="dialog"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        {showCloseButton ? (
          <button
            aria-label={closeLabel}
            className={joinClassNames(styles.closeButton, closeButtonClassName)}
            disabled={isCloseDisabled}
            type="button"
            onClick={requestClose}
          >
            {closeContent ?? <X aria-hidden="true" size={18} />}
          </button>
        ) : null}

        {children}
      </section>
    </div>
  );
}
