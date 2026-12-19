import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReceiptText, Settings2 } from "lucide-react";
import {
  planNames,
  type PlanOffer,
} from "@/modules/auth/hooks/use-business-plan";
import { AppButton } from "@/shared/components/ui/AppButton";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import {
  getPlatformInvoiceQuota,
  planModules,
  type PlanModule,
  getPlatformPlanOffers,
  saveExternalInvoiceUsage,
  savePlatformPlanOffer,
} from "./platform-admin-api";
import styles from "./PlatformAdminPage.module.css";
import panel from "./PlatformPlansPanel.module.css";

function OfferEditor({ offer, userId }: { offer: PlanOffer; userId: string }) {
  const [draft, setDraft] = useState(offer);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: savePlatformPlanOffer,
    onSuccess: (saved) => {
      setDraft(saved);
      void queryClient.invalidateQueries({
        queryKey: ["platform-plan-offers", userId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["platform-businesses", userId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["platform-invoice-quota", userId],
      });
      void queryClient.invalidateQueries({ queryKey: ["plan-offers"] });
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(draft);
  }
  return (
    <form className={panel.offer} onSubmit={submit}>
      <h3>Plan {planNames[offer.code]}</h3>
      <label>
        Precio mensual (COP)
        <input
          type="number"
          min={0}
          max={100000000}
          value={draft.monthlyPrice ?? ""}
          onChange={(e) =>
            setDraft({
              ...draft,
              monthlyPrice: e.target.value ? Number(e.target.value) : null,
            })
          }
          placeholder="Por definir"
        />
      </label>
      <label>
        Precio promocional (COP)
        <input
          type="number"
          min={0}
          max={100000000}
          value={draft.introductoryPrice ?? ""}
          onChange={(e) =>
            setDraft({
              ...draft,
              introductoryPrice: e.target.value ? Number(e.target.value) : null,
            })
          }
          placeholder="Sin promoción"
        />
      </label>
      <label>
        Meses de promoción
        <input
          type="number"
          required
          min={0}
          max={36}
          value={draft.introductoryMonths}
          onChange={(e) =>
            setDraft({ ...draft, introductoryMonths: Number(e.target.value) })
          }
        />
      </label>
      <label>
        Facturas mensuales
        <input
          type="number"
          required
          min={0}
          max={1000}
          disabled={offer.code === "BASIC"}
          value={draft.monthlyInvoiceLimit}
          onChange={(e) =>
            setDraft({ ...draft, monthlyInvoiceLimit: Number(e.target.value) })
          }
        />
      </label>
      <label>
        Usuarios por negocio
        <input
          type="number"
          min={1}
          max={100000}
          value={draft.maxUsers ?? ""}
          onChange={(e) =>
            setDraft({
              ...draft,
              maxUsers: e.target.value ? Number(e.target.value) : null,
            })
          }
          placeholder="Sin límite definido"
        />
      </label>
      <fieldset className={panel.modules}>
        <legend>Funcionalidades incluidas</legend>
        {(Object.keys(planModules) as PlanModule[]).map((module) => (
          <label key={module}>
            <input
              type="checkbox"
              checked={draft.modules.includes(module)}
              disabled={module === "billing" && offer.code === "BASIC"}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  modules: event.target.checked
                    ? [...draft.modules, module]
                    : draft.modules.filter((value) => value !== module),
                  ...(module === "billing" && !event.target.checked
                    ? { monthlyInvoiceLimit: 0 }
                    : {}),
                })
              }
            />
            {planModules[module]}
          </label>
        ))}
      </fieldset>
      {save.isError ? (
        <p className={styles.error} role="alert">
          {getErrorMessage(save.error, "No pudimos guardar el plan.")}
        </p>
      ) : null}
      {save.isSuccess ? (
        <p className={styles.success} role="status">
          Plan actualizado.
        </p>
      ) : null}
      <AppButton type="submit" isLoading={save.isPending}>
        Guardar plan
      </AppButton>
    </form>
  );
}

export function PlatformPlansPanel({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const quota = useQuery({
    queryKey: ["platform-invoice-quota", userId],
    queryFn: getPlatformInvoiceQuota,
    refetchInterval: 30_000,
  });
  const offers = useQuery({
    queryKey: ["platform-plan-offers", userId],
    queryFn: getPlatformPlanOffers,
  });
  const [external, setExternal] = useState<number | null>(null);
  const save = useMutation({
    mutationFn: saveExternalInvoiceUsage,
    onSuccess: (data) => {
      setExternal(null);
      queryClient.setQueryData(["platform-invoice-quota", userId], data);
    },
  });
  return (
    <div className={panel.layout}>
      <section className={styles.card}>
        <div className={styles.detailHeading}>
          <span className={styles.panelIcon}>
            <ReceiptText />
          </span>
          <div>
            <h2>Consumo de facturación Alanube</h2>
            <p className={styles.secondary}>
              Cupo mensual compartido · {quota.data?.month ?? ""}
            </p>
          </div>
        </div>
        {quota.isError ? (
          <AppButton variant="secondary" onClick={() => void quota.refetch()}>
            Reintentar consumo
          </AppButton>
        ) : quota.data ? (
          <>
            <div className={panel.metrics}>
              <div>
                <small>Contratadas</small>
                <strong>{quota.data.limit}</strong>
              </div>
              <div>
                <small>Asignadas a negocios</small>
                <strong>{quota.data.allocated}</strong>
              </div>
              <div>
                <small>Reservadas en CashGo</small>
                <strong>{quota.data.used}</strong>
              </div>
              <div>
                <small>Uso externo registrado</small>
                <strong>{quota.data.externalUsage}</strong>
              </div>
              <div>
                <small>Disponibles</small>
                <strong>{quota.data.remaining}</strong>
              </div>
            </div>
            <progress
              className={panel.progress}
              max={quota.data.limit}
              value={Math.min(
                quota.data.used + quota.data.externalUsage,
                quota.data.limit,
              )}
            />
            {quota.data.allocated > quota.data.limit ? (
              <p className={styles.error} role="alert">
                Los cupos comerciales asignados superan las {quota.data.limit}{" "}
                facturas contratadas. Considera ampliar el cupo de Alanube.
              </p>
            ) : null}
            {quota.data.remaining <= 100 ? (
              <p className={styles.notice} role="status">
                Quedan {quota.data.remaining} facturas disponibles este mes.
              </p>
            ) : null}
            <p className={styles.secondary}>
              El contador registra cada solicitud de emisión una sola vez,
              incluso cuando se reintenta. Registra aquí facturas emitidas
              directamente fuera de CashGo para ajustar el saldo.
            </p>
            <form
              className={panel.external}
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate(external ?? quota.data.externalUsage);
              }}
            >
              <label>
                Consumo externo del mes
                <input
                  type="number"
                  required
                  min={0}
                  max={1000}
                  value={external ?? quota.data.externalUsage}
                  onChange={(e) => setExternal(Number(e.target.value))}
                />
              </label>
              <AppButton type="submit" isLoading={save.isPending}>
                Actualizar saldo
              </AppButton>
            </form>
            {save.isError ? (
              <p role="alert" className={styles.error}>
                {getErrorMessage(save.error, "No pudimos guardar el consumo.")}
              </p>
            ) : null}
            <div className={panel.table}>
              <table>
                <thead>
                  <tr>
                    <th>Empresa</th>
                    <th>Plan</th>
                    <th>Cupo</th>
                    <th>Usadas</th>
                    <th>Disponibles</th>
                  </tr>
                </thead>
                <tbody>
                  {quota.data.rows.map((row) => (
                    <tr key={row.businessId}>
                      <td>{row.businessName}</td>
                      <td>{row.planName}</td>
                      <td>{row.limit}</td>
                      <td>{row.used}</td>
                      <td>{row.remaining}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!quota.data.rows.length ? (
              <p className={styles.secondary}>
                Todavía no hay facturas ni negocios con cupo activo.
              </p>
            ) : null}
          </>
        ) : (
          <p>Cargando consumo…</p>
        )}
      </section>
      <section className={styles.card}>
        <div className={styles.detailHeading}>
          <span className={styles.panelIcon}>
            <Settings2 />
          </span>
          <h2>Configurar oferta comercial</h2>
        </div>
        <p className={styles.secondary}>
          Los cupos actualizados se aplican a los negocios asignados al plan.
          Los precios se muestran en la pantalla de suscripción.
        </p>
        {offers.isError ? (
          <AppButton onClick={() => void offers.refetch()}>
            Reintentar cargar planes
          </AppButton>
        ) : (
          <div className={panel.offers}>
            {(["BASIC", "PRO"] as const).map((code) => {
              const offer = offers.data?.find((item) => item.code === code);
              return offer ? (
                <OfferEditor key={code} offer={offer} userId={userId} />
              ) : null;
            })}
          </div>
        )}
      </section>
    </div>
  );
}
