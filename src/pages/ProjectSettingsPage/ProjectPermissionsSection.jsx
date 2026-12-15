export function ProjectPermissionsSection({
  permsError,
  permsBusy,
  effective,
  assignedSchemeId,
  schemes,
  newSchemeName,
  setNewSchemeName,
  handleAssignScheme,
  handleCreateScheme,
  viewScheme,
  schemeRoles,
  permissionKeys,
  hasGrant,
  handleToggleGrant,
}) {
  return (
    <>
      <h1>Permissions</h1>
      <p className="muted">
        Assign a permission scheme to control which roles hold each capability.
        Projects use the default scheme until you assign a custom one.
      </p>

      {permsError && <p className="banner error">{permsError}</p>}

      <article className="panel">
        <h3>Assigned Scheme</h3>
        <p className="muted">
          {effective?.fallback
            ? `Using the default scheme (${effective?.schemeName || 'Default'}).`
            : `Using ${effective?.schemeName || 'a custom scheme'}.`}
        </p>
        <div className="ps-add-member-row">
          <select
            value={assignedSchemeId}
            onChange={(e) => handleAssignScheme(e.target.value)}
            disabled={permsBusy}
          >
            <option value="">Default scheme</option>
            {schemes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}{s.is_default ? ' (default)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="ps-add-member-row" style={{ marginTop: 12 }}>
          <input
            placeholder="New scheme name"
            value={newSchemeName}
            onChange={(e) => setNewSchemeName(e.target.value)}
            disabled={permsBusy}
          />
          <button
            className="btn btn-primary"
            type="button"
            onClick={handleCreateScheme}
            disabled={!newSchemeName.trim() || permsBusy}
          >
            Create scheme
          </button>
        </div>
      </article>

      {viewScheme && (
        <article className="panel" style={{ marginTop: 16 }}>
          <h3>Grants — {viewScheme.name}</h3>
          <p className="muted">
            A checked box grants the capability to that role and every higher role.
            {viewScheme.is_default ? ' This is the default scheme.' : ''}
          </p>
          <table className="table" style={{ marginTop: 12 }}>
            <thead>
              <tr>
                <th>Capability</th>
                {schemeRoles.map((role) => (
                  <th key={role} style={{ textAlign: 'center', width: 90 }}>{role}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {permissionKeys.map((key) => (
                <tr key={key}>
                  <td><strong>{key}</strong></td>
                  {schemeRoles.map((role) => (
                    <td key={role} style={{ textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={hasGrant(key, role)}
                        onChange={() => handleToggleGrant(key, role, hasGrant(key, role))}
                        disabled={permsBusy}
                        aria-label={`${key} for ${role}`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      )}
    </>
  )
}
