import './FormField.css'

/**
 * FormField (JL-497) — shared stacked label + control wrapper for filter bars
 * and forms. Renders a sentence-case label above the control so labels never
 * slice through input borders.
 */
export function FormField({ id, label, hint, error, className = '', children }) {
  return (
    <div className={`ui-form-field${className ? ` ${className}` : ''}`}>
      {label && (
        <label className="ui-form-field__label" htmlFor={id}>
          {label}
        </label>
      )}
      <div className="ui-form-field__control">{children}</div>
      {hint && !error && <span className="ui-form-field__hint">{hint}</span>}
      {error && <span className="ui-form-field__error" role="alert">{error}</span>}
    </div>
  )
}

export default FormField
