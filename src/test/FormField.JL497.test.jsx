import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FormField } from '../components/common/FormField'

describe('JL-497 — shared stacked FormField', () => {
  it('associates the stacked label with its control via htmlFor/id', () => {
    render(
      <FormField id="filter-actor" label="Actor" hint="Filter by email">
        <input id="filter-actor" type="text" />
      </FormField>,
    )
    expect(screen.getByLabelText('Actor')).toBeInTheDocument()
    expect(screen.getByText('Filter by email')).toBeInTheDocument()
  })

  it('renders an alert role when error is provided', () => {
    render(
      <FormField id="filter-date" label="From" error="Invalid date">
        <input id="filter-date" type="date" />
      </FormField>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid date')
  })
})
