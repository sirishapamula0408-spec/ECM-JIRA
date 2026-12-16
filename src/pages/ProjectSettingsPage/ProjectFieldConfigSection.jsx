export function ProjectFieldConfigSection({
  fieldCfgBanner,
  fieldCfgBusy,
  configurableFields,
  fieldCfg,
  setFieldCfgProp,
  handleSaveFieldCfg,
}) {
  return (
    <>
      <h1>Field configuration</h1>
      <p className="muted">
        Mark fields as required or hidden, or give them a default value. Required fields are
        enforced when an issue is created. Fields left untouched keep their standard behavior.
      </p>

      {fieldCfgBanner.message && (
        <p className={`banner${fieldCfgBanner.type === 'error' ? ' error' : ''}`}>{fieldCfgBanner.message}</p>
      )}

      <article className="panel">
        <table className="table" style={{ marginTop: 4 }}>
          <thead>
            <tr>
              <th>Field</th>
              <th style={{ textAlign: 'center', width: 90 }}>Required</th>
              <th style={{ textAlign: 'center', width: 90 }}>Hidden</th>
              <th style={{ width: 220 }}>Default value</th>
            </tr>
          </thead>
          <tbody>
            {configurableFields.map(({ key, label }) => {
              const cfg = fieldCfg[key] || {}
              return (
                <tr key={key}>
                  <td><strong>{label}</strong></td>
                  <td style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(cfg.isRequired)}
                      onChange={(e) => setFieldCfgProp(key, 'isRequired', e.target.checked)}
                      disabled={fieldCfgBusy}
                      aria-label={`${label} required`}
                    />
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(cfg.isHidden)}
                      onChange={(e) => setFieldCfgProp(key, 'isHidden', e.target.checked)}
                      disabled={fieldCfgBusy}
                      aria-label={`${label} hidden`}
                    />
                  </td>
                  <td>
                    <input
                      value={cfg.defaultValue ?? ''}
                      onChange={(e) => setFieldCfgProp(key, 'defaultValue', e.target.value)}
                      placeholder="—"
                      disabled={fieldCfgBusy}
                      style={{ width: '100%' }}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="ps-actions" style={{ marginTop: 16 }}>
          <button
            className="btn btn-primary"
            type="button"
            onClick={handleSaveFieldCfg}
            disabled={fieldCfgBusy}
          >
            {fieldCfgBusy ? 'Saving...' : 'Save field configuration'}
          </button>
        </div>
      </article>
    </>
  )
}
