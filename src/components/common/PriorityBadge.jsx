/**
 * PriorityBadge (JL-500) — WCAG 1.4.1 non-color priority indicator.
 *
 * Replaces colour-only priority dots with distinct geometric SVG shapes per
 * priority level so priority is distinguishable in greyscale and announced to
 * assistive technology via `role="img"` and `aria-label="Priority: <level>"`.
 */
const PRIORITY_SHAPES = {
  highest: (
    <>
      <path d="M3.5 9.5L8 5l4.5 4.5" />
      <path d="M3.5 13L8 8.5 12.5 13" />
    </>
  ),
  high: <path d="M3.5 10.5L8 6l4.5 4.5" />,
  medium: (
    <>
      <line x1="3.5" y1="6.5" x2="12.5" y2="6.5" />
      <line x1="3.5" y1="10" x2="12.5" y2="10" />
    </>
  ),
  low: <path d="M3.5 6L8 10.5 12.5 6" />,
  lowest: (
    <>
      <path d="M3.5 3.5L8 8l4.5-4.5" />
      <path d="M3.5 7.5L8 12l4.5-4.5" />
    </>
  ),
}

export function PriorityBadge({ priority, className = '' }) {
  const label = priority || 'Medium'
  const slug = String(label).toLowerCase()
  const shape = PRIORITY_SHAPES[slug] || PRIORITY_SHAPES.medium

  return (
    <span
      className={`priority-mark priority-badge priority-${slug}${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={`Priority: ${label}`}
      title={label}
      data-priority={slug}
    >
      <svg
        viewBox="0 0 16 16"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {shape}
      </svg>
    </span>
  )
}

export default PriorityBadge
