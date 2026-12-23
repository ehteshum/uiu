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
        <h2 className="text-base font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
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
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted"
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
          className={cx('field', currency && 'pl-8')}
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
      className={cx('grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-subtle p-1', className)}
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
              'h-9 whitespace-nowrap rounded-md border px-3 text-sm font-medium tabular-nums transition-colors sm:h-8',
              selected
                ? 'border-line-strong bg-surface text-ink'
                : 'border-transparent text-muted hover:text-ink',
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
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <dt className={cx(tone === 'success' ? 'text-success' : 'text-muted')}>{label}</dt>
      <dd
        className={cx(
          'whitespace-nowrap text-right tabular-nums',
          strong ? 'font-semibold' : 'font-medium',
          tone === 'success' && 'text-success',
          tone === 'muted' && 'text-muted',
        )}
      >
        {children}
      </dd>
    </div>
  )
}
