import React, { useId } from 'react'

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ')

interface SectionHeaderProps {
  title: string
  description?: React.ReactNode
  /** Controls aligned to the right of the title. */
  children?: React.ReactNode
}

export function SectionHeader({ title, description, children }: SectionHeaderProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
        {description && <p className="mt-0.5 text-[0.9375rem] text-muted">{description}</p>}
      </div>
      {children}
    </div>
  )
}

interface NumberFieldProps {
  label: string
  value: number | undefined
  /** Receives the raw input text so each caller keeps its own parsing rules. */
  onChange: (raw: string) => void
  hint?: React.ReactNode
  /** Shortcut shown opposite the label. */
  action?: React.ReactNode
  /** Shows a taka sign inside the input. */
  currency?: boolean
  optional?: boolean
  placeholder?: string
  min?: string
  max?: string
  step?: string
}

export function NumberField({
  label,
  value,
  onChange,
  hint,
  action,
  currency,
  optional,
  ...inputProps
}: NumberFieldProps) {
  const id = useId()
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <label htmlFor={id} className="label">
          {label}
          {optional && <span className="font-normal text-muted"> (optional)</span>}
        </label>
        {action}
      </div>
      <div className="relative">
        {currency && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-lg text-muted"
          >
            ৳
          </span>
        )}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={cx('field', currency && 'pl-9')}
          {...inputProps}
        />
      </div>
      {hint && (
        <p id={`${id}-hint`} className="hint mt-1.5">
          {hint}
        </p>
      )}
    </div>
  )
}

interface SegmentedControlProps<T> {
  label: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  className?: string
}

/** Single choice from a few short options. */
export function SegmentedControl<T extends string | number | undefined>({
  label,
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cx('grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-subtle p-1', className)}
    >
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cx(
              'h-10 whitespace-nowrap rounded-lg px-3 text-[0.9375rem] font-semibold tabular-nums transition-colors sm:h-9',
              selected
                ? 'bg-ink text-canvas'
                : 'text-muted hover:text-ink',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

interface ToggleSectionProps {
  title: string
  description: string
  checked: boolean
  onToggle: () => void
  children: React.ReactNode
}

/** An optional cost: switching it on includes it and reveals its inputs. */
export function ToggleSection({
  title,
  description,
  checked,
  onToggle,
  children,
}: ToggleSectionProps) {
  const id = useId()
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-4 rounded-lg text-left"
      >
        <span className="min-w-0">
          <span id={`${id}-title`} className="label block">
            {title}
          </span>
          <span id={`${id}-description`} className="hint mt-0.5 block">
            {description}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={cx(
            'flex h-6 w-10 flex-shrink-0 items-center rounded-full p-0.5 transition-colors',
            checked ? 'bg-accent' : 'bg-line-strong',
          )}
        >
          <span
            className={cx(
              'h-5 w-5 rounded-full bg-white transition-transform',
              checked && 'translate-x-4',
            )}
          />
        </span>
      </button>
      {checked && <div className="mt-4">{children}</div>}
    </div>
  )
}

interface SummaryRowProps {
  label: React.ReactNode
  tone?: 'default' | 'muted' | 'success'
  strong?: boolean
  children: React.ReactNode
}

/** Label/value line. Must be rendered inside a <dl>. */
export function SummaryRow({ label, tone = 'default', strong, children }: SummaryRowProps) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-[0.9375rem]">
      <dt className={cx(tone === 'success' ? 'text-success' : 'text-muted')}>{label}</dt>
      <dd
        className={cx(
          'whitespace-nowrap text-right tabular-nums',
          strong ? 'font-bold' : 'font-semibold',
          tone === 'success' && 'text-success',
          tone === 'muted' && 'text-muted',
        )}
      >
        {children}
      </dd>
    </div>
  )
}

const PANEL_TONES = {
  accent: 'bg-accent',
  success: 'bg-success-solid',
  danger: 'bg-danger-solid',
}

interface ResultPanelProps {
  label: string
  value: string
  tone?: keyof typeof PANEL_TONES
  /** Shown beside the value, e.g. a change indicator. */
  aside?: React.ReactNode
  /** Supporting content inside the filled area. */
  note?: React.ReactNode
  children?: React.ReactNode
}

/** The headline answer on each page, with its details underneath. */
export const ResultPanel = React.forwardRef<HTMLDivElement, ResultPanelProps>(function ResultPanel(
  { label, value, tone = 'accent', aside, note, children },
  ref,
) {
  return (
    <div className="card lg:sticky lg:top-24">
      <div
        ref={ref}
        className={cx(
          '-m-px scroll-mt-4 p-5 text-white sm:p-6',
          children ? 'rounded-t-2xl' : 'rounded-2xl',
          PANEL_TONES[tone],
        )}
      >
        <h3 className="text-[0.9375rem] font-semibold">{label}</h3>
        <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1">
          <p
            className={cx(
              'font-bold leading-none tracking-tight tabular-nums',
              value.length > 6 ? 'text-[2.5rem]' : 'text-6xl',
            )}
          >
            {value}
          </p>
          {aside}
        </div>
        {note && <div className="mt-4 text-[0.9375rem] font-medium">{note}</div>}
      </div>
      {children && <div className="p-5 sm:p-6">{children}</div>}
    </div>
  )
})

/** Position on the 0–4.00 grade scale, with an optional marker to compare against. */
export function GpaScale({
  value,
  marker,
}: {
  value: number
  marker?: { value: number; label: string }
}) {
  const percent = (n: number) => `${Math.min(100, Math.max(0, (n / 4) * 100))}%`
  return (
    <div className="text-[0.8125rem] font-semibold tabular-nums">
      <div aria-hidden="true" className="relative h-2.5 rounded-full bg-black/25">
        <div
          className="h-full rounded-full bg-white transition-[width] duration-300"
          style={{ width: percent(value) }}
        />
        {marker && (
          <span
            className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-ink ring-2 ring-white dark:bg-canvas"
            style={{ left: percent(marker.value) }}
          />
        )}
      </div>
      <div className="mt-2 flex justify-between gap-3">
        <span>{marker ? `${marker.label} ${marker.value.toFixed(2)}` : '0.00'}</span>
        <span>4.00</span>
      </div>
    </div>
  )
}
