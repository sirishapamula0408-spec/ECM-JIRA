export function ProjectScreensSection({
  screensError,
  screensMsg,
  screensBusy,
  screenIssueType,
  setScreenIssueType,
  issueTypes,
  screenConfigured,
  screenFields,
  fieldLabel,
  toggleScreenField,
  moveScreenField,
  handleSaveScreen,
}) {
  return (
    <>
      <h1>Screens</h1>
      <p className="muted">
        Choose which fields appear on the create and edit screens for each issue type.
        Until you save a layout, every field is shown (the default).
      </p>

      {screensError && <p className="banner error">{screensError}</p>}
      {screensMsg && <p className="banner">{screensMsg}</p>}

      <article className="panel">
        <div className="ps-add-member-row">
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            Issue type
            <select
              value={screenIssueType}
              onChange={(e) => setScreenIssueType(e.target.value)}
              disabled={screensBusy}
            >
              {issueTypes.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <span className="pill">{screenConfigured ? 'Custom layout' : 'Default (all fields)'}</span>
        </div>

        <table className="table" style={{ marginTop: 12 }}>
          <thead>
            <tr>
              <th>Field</th>
              <th style={{ textAlign: 'center', width: 100 }}>On create</th>
              <th style={{ textAlign: 'center', width: 100 }}>On edit</th>
              <th style={{ width: 90 }}>Order</th>
            </tr>
          </thead>
          <tbody>
            {screenFields.length > 0 ? screenFields.map((f, i) => (
              <tr key={f.fieldKey}>
                <td>
                  <strong>{fieldLabel(f.fieldKey)}</strong>
                  {f.fieldKey.startsWith('custom:') && <span className="pill" style={{ marginLeft: 8 }}>custom</span>}
                </td>
                <td style={{ textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(f.showOnCreate)}
                    onChange={() => toggleScreenField(i, 'showOnCreate')}
                    disabled={screensBusy}
                    aria-label={`${fieldLabel(f.fieldKey)} on create`}
                  />
                </td>
                <td style={{ textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(f.showOnEdit)}
                    onChange={() => toggleScreenField(i, 'showOnEdit')}
                    disabled={screensBusy}
                    aria-label={`${fieldLabel(f.fieldKey)} on edit`}
                  />
                </td>
                <td>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    onClick={() => moveScreenField(i, -1)}
                    disabled={screensBusy || i === 0}
                    aria-label="Move up"
                  >↑</button>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    onClick={() => moveScreenField(i, 1)}
                    disabled={screensBusy || i === screenFields.length - 1}
                    aria-label="Move down"
                  >↓</button>
                </td>
              </tr>
            )) : (
              <tr><td colSpan="4" className="muted">No fields available.</td></tr>
            )}
          </tbody>
        </table>

        <div className="ps-actions">
          <button
            className="btn btn-primary"
            type="button"
            onClick={handleSaveScreen}
            disabled={screensBusy || screenFields.length === 0}
          >
            {screensBusy ? 'Saving...' : 'Save screen layout'}
          </button>
        </div>
      </article>
    </>
  )
}
