import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PriorityBadge } from '../components/common/PriorityBadge'

describe('JL-500 — PriorityBadge non-color indicators (WCAG 1.4.1)', () => {
  const levels = ['Highest', 'High', 'Medium', 'Low', 'Lowest']

  it('announces every priority level with role="img" and aria-label', () => {
    for (const level of levels) {
      const { unmount } = render(<PriorityBadge priority={level} />)
      const el = screen.getByRole('img', { name: `Priority: ${level}` })
      expect(el).toBeInTheDocument()
      expect(el).toHaveClass('priority-mark', 'priority-badge', `priority-${level.toLowerCase()}`)
      unmount()
    }
  })

  it('renders a distinct SVG shape for every priority level (distinguishable in greyscale)', () => {
    const shapes = new Set()
    for (const level of levels) {
      const { container, unmount } = render(<PriorityBadge priority={level} />)
      const svg = container.querySelector('svg')
      expect(svg).toBeTruthy()
      shapes.add(svg.innerHTML)
      unmount()
    }
    expect(shapes.size).toBe(levels.length)
  })

  it('defaults missing priority to Medium', () => {
    render(<PriorityBadge priority={undefined} />)
    expect(screen.getByRole('img', { name: 'Priority: Medium' })).toHaveClass('priority-medium')
  })
})
