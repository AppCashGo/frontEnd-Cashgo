import type { ReactNode } from "react";
import { SideDrawer } from "@/shared/components/ui/SideDrawer";

type CashRegisterRetailDrawerProps = {
  isOpen: boolean;
  ariaLabel?: string;
  confirmClose?: boolean;
  title: string;
  description?: string;
  footer?: ReactNode;
  navigation?: ReactNode;
  scrollKey?: string;
  headerStatus?: ReactNode;
  className?: string;
  panelClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
  onClose: () => void;
  children: ReactNode;
};

export function CashRegisterRetailDrawer({
  isOpen,
  ariaLabel,
  confirmClose = false,
  title,
  description,
  footer,
  navigation,
  scrollKey,
  headerStatus,
  className,
  panelClassName,
  bodyClassName,
  footerClassName,
  onClose,
  children,
}: CashRegisterRetailDrawerProps) {
  return (
    <SideDrawer
      ariaLabel={ariaLabel}
      closeLabel="Cerrar"
      bodyClassName={bodyClassName}
      className={className}
      description={description}
      footer={footer}
      navigation={navigation}
      scrollKey={scrollKey}
      headerStatus={headerStatus}
      footerClassName={footerClassName}
      confirmClose={confirmClose}
      isOpen={isOpen}
      panelClassName={panelClassName}
      title={title}
      onClose={onClose}
    >
      {children}
    </SideDrawer>
  );
}
