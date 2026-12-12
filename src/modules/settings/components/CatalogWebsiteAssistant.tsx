import { useState, type CSSProperties } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react'
import { websiteTemplates } from '@/modules/catalog/types/catalog-website'
import { AppButton } from '@/shared/components/ui/AppButton'
import { ModalShell } from '@/shared/components/ui/ModalShell'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { generateWebsiteProposal, type WebsiteProposal } from '../services/catalog-website-api'
import styles from './CatalogWebsiteAssistant.module.css'

export function CatalogWebsiteAssistant({ businessId, businessName, onApply, onClose }: {
  businessId: string
  businessName: string
  onApply: (proposal: WebsiteProposal) => void
  onClose: () => void
}) {
  const [description, setDescription] = useState('')
  const [refinement, setRefinement] = useState('')
  const [result, setResult] = useState<Awaited<ReturnType<typeof generateWebsiteProposal>> | null>(null)
  const generation = useMutation({
    mutationFn: (adjustment?: string) => generateWebsiteProposal(businessId, {
      businessName: Array.from(businessName.trim()).slice(0, 100).join('') || 'Mi tienda',
      description: description.trim(),
      refinement: adjustment,
    }),
    onSuccess: (response) => {
      setResult(response)
      setRefinement('')
    },
  })
  const proposal = result?.proposal
  const brief = Array.from(description.trim()).length

  return (
    <ModalShell ariaLabel="Asistente de sitio web" isOpen isCloseDisabled={generation.isPending} onClose={onClose} panelClassName={styles.panel}>
      <header className={styles.header}>
        <span className={styles.icon}><Sparkles aria-hidden="true" /></span>
        <div>
          <h2>{proposal ? 'Revisa tu propuesta' : 'Diseña tu tienda con IA'}</h2>
          <p>{proposal
            ? 'Puedes ajustar la propuesta o llevarla al lienzo para seguir editando.'
            : 'Cuéntanos qué vendes, quién te compra y qué estilo te gustaría para tu sitio.'}</p>
        </div>
      </header>
      <form className={styles.content} onSubmit={(event) => {
        event.preventDefault()
        if (generation.isPending || (proposal ? !refinement.trim() : brief < 15)) return
        generation.mutate(proposal ? refinement.trim() : undefined)
      }}>
        {proposal ? <>
          <div className={styles.sample} style={{
            '--assistant-site-accent': proposal.accent, '--assistant-site-background': proposal.background,
          } as CSSProperties}>
            <div className={styles.sampleHeading}>
              <strong>{websiteTemplates[proposal.template].label}</strong>
              <span>{result?.source === 'ai' ? 'Generada con IA' : 'Propuesta de plantilla'}</span>
            </div>
            <h3>{proposal.heroTitle}</h3>
            {proposal.heroText ? <p>{proposal.heroText}</p> : null}
          </div>
          <div className={styles.sections}>
            <h3>{proposal.aboutTitle}</h3>
            {proposal.aboutText ? <p>{proposal.aboutText}</p> : null}
            {proposal.pages.length ? <>
              <h3>Páginas sugeridas</h3>
              <ul>{proposal.pages.map((item, index) => <li key={index}>{item.title}</li>)}</ul>
            </> : null}
          </div>
          {result?.source === 'template' ? <p className={styles.note}>
            La generación con IA está desactivada en este entorno. Puedes aplicar esta plantilla al borrador.
          </p> : null}
          <label className={styles.field}><span>¿Qué quieres ajustar?</span>
            <textarea rows={2} maxLength={600} value={refinement} disabled={generation.isPending}
              placeholder="Por ejemplo, usa un estilo más compacto." onChange={(event) => setRefinement(event.target.value)} />
          </label>
          <p className={styles.note}>Al aplicar, cambiarán los colores y textos de portada y presentación. Las imágenes y páginas existentes se conservan.</p>
        </> : (
          <label className={styles.field}><span>Describe tu negocio</span>
            <textarea rows={5} required minLength={15} maxLength={1800} disabled={generation.isPending}
              value={description} placeholder="Por ejemplo, tengo una heladería artesanal. Quiero una portada cálida y un sitio donde se vean mis productos."
              onChange={(event) => setDescription(event.target.value)} />
            <small>{description.length}/1800 caracteres</small>
          </label>
        )}
        {generation.isError ? (
          <p role="alert" className={styles.error}>{getErrorMessage(generation.error, 'No pudimos preparar la propuesta.')}</p>
        ) : null}
        <div className={styles.actions}>
          {proposal ? (
            <>
              <AppButton key="edit" variant="ghost" disabled={generation.isPending} startIcon={<ArrowLeft aria-hidden="true" />}
                onClick={() => { setResult(null); generation.reset() }}>Editar descripción</AppButton>
              <AppButton key="refine" type="submit" variant="secondary" disabled={!refinement.trim()} isLoading={generation.isPending}
                loadingLabel="Ajustando…">Ajustar propuesta</AppButton>
              <AppButton key="apply" disabled={generation.isPending} endIcon={<ArrowRight aria-hidden="true" />}
                onClick={() => onApply(proposal)}>Aplicar al borrador</AppButton>
            </>
          ) : (
            <>
              <AppButton key="skip" variant="ghost" disabled={generation.isPending} onClick={onClose}>Omitir</AppButton>
              <AppButton key="generate" type="submit" startIcon={<Sparkles aria-hidden="true" />} disabled={brief < 15}
                isLoading={generation.isPending} loadingLabel="Preparando propuesta…">Generar propuesta</AppButton>
            </>
          )}
        </div>
      </form>
    </ModalShell>
  )
}
