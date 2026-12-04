import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronDown,
  Download,
  Eye,
  FlaskConical,
  ReceiptText,
  RefreshCw,
  Search,
  UsersRound,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { AppButton } from "@/shared/components/ui/AppButton";
import { AppDrawer } from "@/shared/components/ui/AppDrawer";
import { RetailEmptyState } from "@/shared/components/retail/RetailEmptyState";
import retail from "@/shared/components/retail/RetailUI.module.css";
import { downloadBlobFile } from "@/shared/utils/download-blob-file";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import { getAlanubeSandboxInvoiceStatusLabel } from "../i18n/billing-copy";
import {
  alanubeSandboxInvoicesKey,
  getAlanubeSandboxInvoices,
  downloadAlanubeSandboxInvoice,
  requestAlanubeSandboxInvoice,
  type AlanubeSandboxInvoiceRecord,
} from "../services/alanube-connection-api";
import { formatBillingCurrency, formatBillingDateTime } from "../utils/format-billing";
import styles from "../pages/BillingPage.module.css";
import { AlanubeSandboxCreditNotes } from "./AlanubeSandboxCreditNotes";
import { SandboxPdfPreview, type SandboxPreviewDocument } from "./SandboxPdfPreview";

type InvoiceFilter = "ALL" | "ACCEPTED" | "PENDING" | "REJECTED" | "ADJUSTED";

function searchKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();
}

function matchesStatus(invoice: AlanubeSandboxInvoiceRecord, filter: InvoiceFilter) {
  if (filter === "ALL") return true;
  if (filter === "ADJUSTED") return Boolean(invoice.adjustment);
  if (filter === "ACCEPTED")
    return invoice.status === "ACCEPTED" || invoice.status === "ACCEPTED_WITH_OBSERVATIONS";
  return invoice.status === filter;
}

export function AlanubeSandboxInvoiceList({
  businessId,
  languageCode,
  onConfigure,
  showUnavailable = false,
}: {
  businessId: string;
  languageCode: AppLanguageCode;
  onConfigure?: () => void;
  showUnavailable?: boolean;
}) {
  const [detailView, setDetailView] = useState<"INVOICE" | "CREDITS">("INVOICE");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<InvoiceFilter>("ALL");
  const [preview, setPreview] = useState<{ saleId: number; document: SandboxPreviewDocument } | null>(null);
  const previewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [params, setParams] = useSearchParams();
  const linkedSaleId = params.get("sandboxSale");
  const english = languageCode === "en";
  const title = english ? "Alanube test invoices" : "Facturas de prueba de Alanube";
  const buyer = english ? "Final consumer" : "Consumidor final";
  const searchLabel = english
    ? "Search customer or invoice number"
    : "Buscar cliente o número de factura";
  const viewLabel = english ? "View details" : "Ver detalle";
  const labels = {
    number: english ? "Invoice" : "Factura",
    date: english ? "Requested" : "Solicitud",
    status: english ? "Status" : "Estado",
    total: english ? "Net amount" : "Valor neto",
    sale: english ? "Sale" : "Venta",
    customer: english ? "Customer in CashGo" : "Cliente en CashGo",
  };
  const filters: { id: InvoiceFilter; label: string }[] = [
    { id: "ALL", label: english ? "All" : "Todas" },
    { id: "ACCEPTED", label: english ? "Accepted" : "Aceptadas" },
    { id: "PENDING", label: english ? "Pending" : "Pendientes" },
    { id: "REJECTED", label: english ? "Rejected" : "Rechazadas" },
    { id: "ADJUSTED", label: english ? "Adjusted" : "Con notas crédito" },
  ];
  const client = useQueryClient();
  const queryKey = [...alanubeSandboxInvoicesKey, businessId];
  const query = useQuery({
    queryKey,
    queryFn: () => getAlanubeSandboxInvoices(businessId),
    enabled: Boolean(businessId),
    retry: false,
  });
  const download = useMutation({
    mutationFn: ({ saleId }: AlanubeSandboxInvoiceRecord) =>
      downloadAlanubeSandboxInvoice(businessId, saleId),
    onSuccess: ({ blob, filename }, invoice) =>
      downloadBlobFile(blob, filename ?? `${invoice.number}.zip`),
  });
  const retry = useMutation({
    mutationFn: (saleId: number) => requestAlanubeSandboxInvoice(businessId, String(saleId)),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });

  if (!query.data?.enabled && !linkedSaleId) {
    return showUnavailable ? (
      <RetailEmptyState
        icon={<FlaskConical aria-hidden="true" />}
        title={query.isPending
          ? (english ? "Loading test invoices…" : "Cargando facturas de prueba…")
          : (english ? "No test invoices available" : "No hay facturas de prueba disponibles")}
      />
    ) : null;
  }

  const invoices = query.data?.invoices ?? [];
  const selected = invoices.find(({ saleId }) => String(saleId) === linkedSaleId);
  const hasArchive = selected?.reference && matchesStatus(selected, "ACCEPTED");
  const activePreview = selected && preview?.saleId === selected.saleId ? preview.document : null;
  const actionError =
    download.variables?.saleId === selected?.saleId
      ? download.error
      : retry.variables === selected?.saleId
        ? retry.error
        : null;
  const term = searchKey(search);
  const groups = new Map<
    number | null,
    { name: string; invoices: AlanubeSandboxInvoiceRecord[] }
  >();
  for (const invoice of invoices) {
    const name = invoice.customer?.name ?? buyer;
    if (
      !matchesStatus(invoice, statusFilter) ||
      !searchKey(`${name} ${invoice.number} ${invoice.saleNumber}`).includes(term)
    )
      continue;
    const customerId = invoice.customer?.id ?? null;
    const group = groups.get(customerId);
    if (group) group.invoices.push(invoice);
    else groups.set(customerId, { name, invoices: [invoice] });
  }

  function openPreview(saleId: number, document: SandboxPreviewDocument, trigger: HTMLButtonElement) {
    previewTriggerRef.current = trigger;
    setPreview({ saleId, document });
  }

  function closePreview() {
    setPreview(null);
    requestAnimationFrame(() => previewTriggerRef.current?.focus({ preventScroll: true }));
  }

  function select(saleId: number | null) {
    setDetailView("INVOICE");
    setPreview(null);
    previewTriggerRef.current = null;
    download.reset();
    retry.reset();
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (saleId === null) next.delete("sandboxSale");
        else next.set("sandboxSale", String(saleId));
        next.set("view", "sandbox");
        return next;
      },
      { replace: true },
    );
  }

  function statusPills(invoice: AlanubeSandboxInvoiceRecord) {
    const tone =
      invoice.status === "PENDING"
        ? styles.statusPending
        : invoice.status === "REJECTED"
          ? styles.statusRejected
          : invoice.status === "ACCEPTED_WITH_OBSERVATIONS"
            ? styles.statusPartial
            : styles.statusApproved;
    const adjustment =
      invoice.adjustment === "CANCELLED"
        ? english
          ? "Cancelled"
          : "Anulada"
        : invoice.adjustment === "FULL_CREDIT"
          ? english
            ? "Fully credited"
            : "Crédito total"
          : invoice.adjustment === "PARTIAL_CREDIT"
            ? english
              ? "Partial credit"
              : "Crédito parcial"
            : null;
    return (
      <div className={styles.sandboxPills}>
        <span className={`${styles.statusPill} ${tone}`}>
          {getAlanubeSandboxInvoiceStatusLabel(invoice.status, languageCode)}
        </span>
        {adjustment && (
          <span
            className={`${styles.statusPill} ${invoice.adjustment === "CANCELLED" ? styles.statusCancelled : styles.statusPending}`}
          >
            {adjustment}
          </span>
        )}
      </div>
    );
  }

  return (
    <section aria-label={title} className={`${retail.tableCard} ${styles.sandboxWorkspace}`}>
      <header className={styles.sandboxHeader}>
        <span className={styles.sandboxIcon}>
          <ReceiptText aria-hidden="true" />
        </span>
        <div>
          <h2>{title}</h2>
          <p>
            {english
              ? "Invoices and credit notes grouped by customer."
              : "Facturas y notas crédito agrupadas por cliente."}
          </p>
        </div>
        <span className={styles.sandboxTag}>
          <FlaskConical aria-hidden="true" /> Sandbox
        </span>
      </header>
      <div className={styles.sandboxToolbar}>
        <label className={styles.sandboxSearch}>
          <Search aria-hidden="true" />
          <input
            aria-label={searchLabel}
            placeholder={searchLabel}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div
          className={styles.sandboxFilters}
          role="group"
          aria-label={english ? "Filter by status" : "Filtrar por estado"}
        >
          {filters.map((filter) => (
            <button
              key={filter.id}
              type="button"
              aria-pressed={statusFilter === filter.id}
              onClick={() => setStatusFilter(filter.id)}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>
      {groups.size > 0 ? (
        <div className={retail.tableScroller}>
          <table className={`${retail.table} ${styles.sandboxTable}`}>
            <thead>
              <tr>
                <th scope="col">{labels.number}</th>
                <th scope="col">{labels.date}</th>
                <th scope="col">{labels.total}</th>
                <th scope="col">{labels.status}</th>
                <th scope="col">{english ? "Actions" : "Acciones"}</th>
              </tr>
            </thead>
            {[...groups].map(([id, group]) => (
              <tbody key={id ?? "consumer"}>
                <tr className={styles.sandboxCustomerRow}>
                  <th colSpan={5} scope="rowgroup">
                    <div>
                      <UsersRound aria-hidden="true" /> {group.name}{" "}
                      <span>{group.invoices.length}</span>
                    </div>
                  </th>
                </tr>
                {group.invoices.map((invoice) => (
                  <tr key={invoice.saleId}>
                    <td data-label={labels.number}>
                      <strong>{invoice.number}</strong>
                      <small>{invoice.saleNumber}</small>
                    </td>
                    <td data-label={labels.date}>
                      {formatBillingDateTime(invoice.createdAt, languageCode)}
                    </td>
                    <td data-label={labels.total}>
                      <strong>{formatBillingCurrency(invoice.balance, languageCode)}</strong>
                      {invoice.adjustment && (
                        <small>
                          {english ? "Original" : "Total original"}{" "}
                          {formatBillingCurrency(invoice.total, languageCode)}
                        </small>
                      )}
                    </td>
                    <td data-label={labels.status}>{statusPills(invoice)}</td>
                    <td>
                      <AppButton
                        aria-label={`${viewLabel} ${invoice.number}`}
                        onClick={() => select(invoice.saleId)}
                        size="sm"
                        variant="secondary"
                        endIcon={<ArrowUpRight aria-hidden="true" />}
                      >
                        {viewLabel}
                      </AppButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      ) : (
        <RetailEmptyState
          icon={<ReceiptText aria-hidden="true" />}
          title={
            query.isPending
              ? english
                ? "Loading test invoices…"
                : "Cargando facturas de prueba…"
              : english
                ? "No matching test invoices"
                : "No hay facturas de prueba para mostrar"
          }
          action={
            term || statusFilter !== "ALL" ? (
              <AppButton
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                }}
              >
                {english ? "Clear filters" : "Limpiar filtros"}
              </AppButton>
            ) : undefined
          }
        />
      )}

      <AppDrawer
        isOpen={linkedSaleId !== null}
        footerClassName={activePreview ? styles.hiddenPreviewFooter : undefined}
        size={activePreview ? "xl" : "lg"}
        onClose={() => select(null)}
        title={selected?.number ?? title}
        description={
          english ? "Test document · Alanube sandbox" : "Documento de prueba · Sandbox de Alanube"
        }
        footer={
          selected && (hasArchive || selected.canRetry) ? (
            <div className={styles.sandboxDownload}>
              {actionError && (
                <p role="alert">
                  {getErrorMessage(
                    actionError,
                    english
                      ? "Could not complete the request."
                      : "No pudimos completar la solicitud.",
                  )}
                </p>
              )}
              {hasArchive ? (
                <div className={styles.invoiceActions}>
                  <AppButton
                    startIcon={<Eye aria-hidden="true" />}
                    onClick={(event) => openPreview(selected.saleId, { number: selected.number }, event.currentTarget)}
                  >
                    {english ? "View invoice" : "Ver factura"}
                  </AppButton>
                  <AppButton
                    variant="secondary"
                    isLoading={download.isPending}
                    loadingLabel={english ? "Downloading…" : "Descargando…"}
                    onClick={() => download.mutate(selected)}
                    startIcon={<Download aria-hidden="true" />}
                  >
                    {english ? "Download invoice (PDF and XML)" : "Descargar factura (PDF y XML)"}
                  </AppButton>
                </div>
              ) : (
                <AppButton
                  isLoading={retry.isPending}
                  onClick={() => retry.mutate(selected.saleId)}
                  startIcon={<RefreshCw aria-hidden="true" />}
                >
                  {english ? "Check submission" : "Comprobar envío"}
                </AppButton>
              )}
            </div>
          ) : undefined
        }
      >
        {activePreview && selected && (
          <SandboxPdfPreview
            businessId={businessId}
            saleId={selected.saleId}
            document={activePreview}
            english={english}
            onBack={closePreview}
          />
        )}
        {selected ? (
          <div hidden={Boolean(activePreview)}>
            <div className={styles.sandboxDrawer}>
              <section
                className={styles.sandboxSummary}
                aria-label={english ? "Invoice summary" : "Resumen de factura"}
              >
                {statusPills(selected)}
                <dl>
                  <div>
                    <dt>{english ? "Original total" : "Total original"}</dt>
                    <dd>{formatBillingCurrency(selected.total, languageCode)}</dd>
                  </div>
                  {selected.creditedTotal > 0 && (
                    <>
                      <div>
                        <dt>{english ? "Credit notes" : "Notas crédito"}</dt>
                        <dd>{formatBillingCurrency(selected.creditedTotal, languageCode)}</dd>
                      </div>
                      <div>
                        <dt>{english ? "Net total" : "Valor neto"}</dt>
                        <dd>{formatBillingCurrency(selected.balance, languageCode)}</dd>
                      </div>
                    </>
                  )}
                </dl>
              </section>
              <dl className={styles.sandboxDetail}>
                <div>
                  <dt>{labels.customer}</dt>
                  <dd>{selected.customer?.name ?? buyer}</dd>
                </div>
                <div>
                  <dt>{labels.sale}</dt>
                  <dd>{selected.saleNumber}</dd>
                </div>
                <div>
                  <dt>{labels.date}</dt>
                  <dd>{formatBillingDateTime(selected.createdAt, languageCode)}</dd>
                </div>
              </dl>
              {hasArchive && (
                <div className={styles.billingNav} role="group" aria-label={english ? "Document detail" : "Detalle del documento"}>
                  <button aria-pressed={detailView === "INVOICE"} type="button" onClick={() => setDetailView("INVOICE")}>
                    <ReceiptText aria-hidden="true" /> {english ? "Invoice" : "Factura"}
                  </button>
                  <button aria-pressed={detailView === "CREDITS"} type="button" onClick={() => setDetailView("CREDITS")}>
                    {english ? "Credit notes and returns" : "Notas crédito y devoluciones"}
                  </button>
                </div>
              )}
              {hasArchive && (
                <AlanubeSandboxCreditNotes
                  key={selected.saleId}
                  businessId={businessId}
                  saleId={selected.saleId}
                  languageCode={languageCode}
                  detailView={detailView}
                  onPreview={(document, trigger) => openPreview(selected.saleId, document, trigger)}
                  onConfigure={
                    onConfigure
                      ? () => {
                          select(null);
                          onConfigure();
                        }
                      : undefined
                  }
                />
              )}
              <details className={styles.sandboxTechnical}>
                <summary>
                  {english ? "Alanube details" : "Datos de Alanube"}{" "}
                  <ChevronDown aria-hidden="true" />
                </summary>
                <dl className={styles.sandboxDetail}>
                  <div>
                    <dt>{english ? "Sandbox buyer" : "Comprador enviado al sandbox"}</dt>
                    <dd>{buyer}</dd>
                  </div>
                  <div>
                    <dt>{english ? "Alanube reference" : "Referencia de Alanube"}</dt>
                    <dd>{selected.reference ?? "—"}</dd>
                  </div>
                  {selected.providerCode && (
                    <div>
                      <dt>{english ? "Response code" : "Código de respuesta"}</dt>
                      <dd>{selected.providerCode}</dd>
                    </div>
                  )}
                </dl>
              </details>
            </div>
          </div>
        ) : (
          <p role="status">
            {query.isPending
              ? english
                ? "Loading invoice…"
                : "Cargando factura…"
              : english
                ? "Could not find this test invoice."
                : "No se encontró esta factura de prueba."}
          </p>
        )}
      </AppDrawer>
    </section>
  );
}
