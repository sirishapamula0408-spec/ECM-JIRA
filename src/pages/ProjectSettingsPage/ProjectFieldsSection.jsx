export function ProjectFieldsSection({
  fieldsError,
  fieldsBusy,
  priorities,
  statuses,
  components,
  isGlobal,
  newPriority,
  setNewPriority,
  handleAddPriority,
  handleDeletePriority,
  newStatus,
  setNewStatus,
  statusCategories,
  handleAddStatus,
  handleDeleteStatus,
  editingComponent,
  setEditingComponent,
  startEditComponent,
  handleUpdateComponent,
  handleDeleteComponent,
  newComponent,
  setNewComponent,
  handleAddComponent,
}) {
  return (
    <>
      <h1>Statuses &amp; Priorities</h1>
      <p className="muted">
        Customize the priorities and statuses used by this project. Global defaults apply
        until you add project-specific values.
      </p>

      {fieldsError && <p className="banner error">{fieldsError}</p>}

      <article className="panel">
        <h3>Priorities</h3>
        <table className="table" style={{ marginTop: 12 }}>
          <thead>
            <tr>
              <th style={{ width: 60 }}>Color</th>
              <th>Name</th>
              <th>Scope</th>
              <th style={{ width: 80 }} />
            </tr>
          </thead>
          <tbody>
            {priorities.length > 0 ? priorities.map((p) => (
              <tr key={p.id}>
                <td><span className="ps-color-swatch" style={{ background: p.color }} /></td>
                <td><strong>{p.name}</strong></td>
                <td><span className="pill">{isGlobal(p) ? 'Global default' : 'Project'}</span></td>
                <td>
                  {!isGlobal(p) && (
                    <button
                      className="btn btn-ghost btn-sm ps-remove-btn"
                      type="button"
                      onClick={() => handleDeletePriority(p.id)}
                      disabled={fieldsBusy}
                    >
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            )) : (
              <tr><td colSpan="4" className="muted">No priorities configured.</td></tr>
            )}
          </tbody>
        </table>
        <div className="ps-add-member-row" style={{ marginTop: 12 }}>
          <input
            type="color"
            value={newPriority.color}
            onChange={(e) => setNewPriority((c) => ({ ...c, color: e.target.value }))}
            disabled={fieldsBusy}
            style={{ width: 44, padding: 2 }}
          />
          <input
            placeholder="New priority name"
            value={newPriority.name}
            onChange={(e) => setNewPriority((c) => ({ ...c, name: e.target.value }))}
            disabled={fieldsBusy}
          />
          <button
            className="btn btn-primary"
            type="button"
            onClick={handleAddPriority}
            disabled={!newPriority.name.trim() || fieldsBusy}
          >
            Add
          </button>
        </div>
      </article>

      <article className="panel" style={{ marginTop: 16 }}>
        <h3>Statuses</h3>
        <table className="table" style={{ marginTop: 12 }}>
          <thead>
            <tr>
              <th style={{ width: 60 }}>Color</th>
              <th>Name</th>
              <th>Category</th>
              <th>Scope</th>
              <th style={{ width: 80 }} />
            </tr>
          </thead>
          <tbody>
            {statuses.length > 0 ? statuses.map((s) => (
              <tr key={s.id}>
                <td><span className="ps-color-swatch" style={{ background: s.color }} /></td>
                <td><strong>{s.name}</strong></td>
                <td><span className="pill">{s.category}</span></td>
                <td><span className="pill">{isGlobal(s) ? 'Global default' : 'Project'}</span></td>
                <td>
                  {!isGlobal(s) && (
                    <button
                      className="btn btn-ghost btn-sm ps-remove-btn"
                      type="button"
                      onClick={() => handleDeleteStatus(s.id)}
                      disabled={fieldsBusy}
                    >
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            )) : (
              <tr><td colSpan="5" className="muted">No statuses configured.</td></tr>
            )}
          </tbody>
        </table>
        <div className="ps-add-member-row" style={{ marginTop: 12 }}>
          <input
            type="color"
            value={newStatus.color}
            onChange={(e) => setNewStatus((c) => ({ ...c, color: e.target.value }))}
            disabled={fieldsBusy}
            style={{ width: 44, padding: 2 }}
          />
          <input
            placeholder="New status name"
            value={newStatus.name}
            onChange={(e) => setNewStatus((c) => ({ ...c, name: e.target.value }))}
            disabled={fieldsBusy}
          />
          <select
            value={newStatus.category}
            onChange={(e) => setNewStatus((c) => ({ ...c, category: e.target.value }))}
            disabled={fieldsBusy}
            className="ps-role-select"
          >
            {statusCategories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
          <button
            className="btn btn-primary"
            type="button"
            onClick={handleAddStatus}
            disabled={!newStatus.name.trim() || fieldsBusy}
          >
            Add
          </button>
        </div>
      </article>

      <article className="panel" style={{ marginTop: 16 }}>
        <h3>Components</h3>
        <p className="muted" style={{ marginTop: 4 }}>
          First-class components for this project. Assign them to issues from the issue detail page.
        </p>
        <table className="table" style={{ marginTop: 12 }}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Description</th>
              <th>Lead</th>
              <th style={{ width: 80 }}>Issues</th>
              <th style={{ width: 80 }} />
            </tr>
          </thead>
          <tbody>
            {components.length > 0 ? components.map((c) => (
              editingComponent?.id === c.id ? (
                <tr key={c.id}>
                  <td>
                    <input
                      aria-label={`Name for ${c.name}`}
                      value={editingComponent.name}
                      onChange={(e) => setEditingComponent((ec) => ({ ...ec, name: e.target.value }))}
                      disabled={fieldsBusy}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Description for ${c.name}`}
                      value={editingComponent.description}
                      onChange={(e) => setEditingComponent((ec) => ({ ...ec, description: e.target.value }))}
                      disabled={fieldsBusy}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Lead for ${c.name}`}
                      value={editingComponent.lead}
                      onChange={(e) => setEditingComponent((ec) => ({ ...ec, lead: e.target.value }))}
                      disabled={fieldsBusy}
                    />
                  </td>
                  <td><span className="pill">{c.issueCount}</span></td>
                  <td>
                    <button
                      className="btn btn-primary btn-sm"
                      type="button"
                      onClick={handleUpdateComponent}
                      disabled={!editingComponent.name.trim() || fieldsBusy}
                    >
                      Save
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      onClick={() => setEditingComponent(null)}
                      disabled={fieldsBusy}
                    >
                      Cancel
                    </button>
                  </td>
                </tr>
              ) : (
                <tr key={c.id}>
                  <td><strong>{c.name}</strong></td>
                  <td className="muted">{c.description || '—'}</td>
                  <td className="muted">{c.lead || '—'}</td>
                  <td><span className="pill">{c.issueCount}</span></td>
                  <td>
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      onClick={() => startEditComponent(c)}
                      disabled={fieldsBusy}
                    >
                      Edit
                    </button>
                    <button
                      className="btn btn-ghost btn-sm ps-remove-btn"
                      type="button"
                      onClick={() => handleDeleteComponent(c.id)}
                      disabled={fieldsBusy}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              )
            )) : (
              <tr><td colSpan="5" className="muted">No components configured.</td></tr>
            )}
          </tbody>
        </table>
        <div className="ps-add-member-row" style={{ marginTop: 12 }}>
          <input
            placeholder="New component name"
            value={newComponent.name}
            onChange={(e) => setNewComponent((c) => ({ ...c, name: e.target.value }))}
            disabled={fieldsBusy}
          />
          <input
            placeholder="Description (optional)"
            value={newComponent.description}
            onChange={(e) => setNewComponent((c) => ({ ...c, description: e.target.value }))}
            disabled={fieldsBusy}
          />
          <input
            placeholder="Lead (optional)"
            value={newComponent.lead}
            onChange={(e) => setNewComponent((c) => ({ ...c, lead: e.target.value }))}
            disabled={fieldsBusy}
          />
          <button
            className="btn btn-primary"
            type="button"
            onClick={handleAddComponent}
            disabled={!newComponent.name.trim() || fieldsBusy}
          >
            Add
          </button>
        </div>
      </article>
    </>
  )
}
