import { useId, useState } from 'react'

interface Props {
  label: string
  value: number
  onCommit: (value: number) => void
  /** Unidad visible tras la etiqueta, p. ej. "m" o "s". */
  unit?: string
  step?: number
  errors?: readonly string[]
  /** Etiqueta solo para lectores de pantalla (en tablas, donde la cabecera ya la muestra). */
  hideLabel?: boolean
  /**
   * Error de un conjunto de campos (p. ej. la velocidad entre dos puntos de ruta), mostrado
   * fuera del campo: lo marca como inválido y enlaza ese mensaje.
   */
  groupErrorId?: string | undefined
}

const format = (v: number) => String(Math.round(v * 100) / 100)

/**
 * Campo numérico que confirma al salir o con Enter (Escape cancela). Mientras se escribe
 * guarda el texto tal cual: valores intermedios como "-" o "4." no se pierden ni se validan.
 */
export function NumberField({ label, value, onCommit, unit, step = 0.1, errors = [], hideLabel = false, groupErrorId }: Props) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const invalid = errors.length > 0
  const describedBy = [invalid ? `${id}-error` : null, groupErrorId ?? null].filter(Boolean).join(' ') || undefined

  const commit = () => {
    if (draft === null) return
    const parsed = Number(draft.replace(',', '.'))
    if (draft.trim() !== '' && Number.isFinite(parsed) && parsed !== value) onCommit(parsed)
    setDraft(null)
  }

  return (
    <div className={`field${invalid ? ' field--invalid' : ''}`}>
      <label htmlFor={id} className={hideLabel ? 'visually-hidden' : undefined}>
        {label}
        {unit && !hideLabel ? <span className="unit"> ({unit})</span> : null}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        value={draft ?? format(value)}
        aria-invalid={invalid || groupErrorId !== undefined || undefined}
        aria-describedby={describedBy}
        onFocus={(e) => {
          setDraft(format(value))
          e.currentTarget.select()
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          else if (e.key === 'Escape') {
            const input = e.currentTarget
            setDraft(null)
            // Se quita el foco en el siguiente cuadro, cuando ya no hay borrador que confirmar.
            requestAnimationFrame(() => input.blur())
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const base = Number((draft ?? format(value)).replace(',', '.'))
            if (Number.isFinite(base)) setDraft(format(base + (e.key === 'ArrowUp' ? step : -step)))
          }
        }}
      />
      {invalid ? (
        <span id={`${id}-error`} className="field-error">
          {errors.map((e) => e.slice(e.indexOf(': ') + 2)).join(' · ')}
        </span>
      ) : null}
    </div>
  )
}
