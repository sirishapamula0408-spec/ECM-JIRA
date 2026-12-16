import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useNotifications } from '../../context/NotificationContext'
import { timeAgo } from '../../utils/timeAgo'
import './NotificationDropdown.css'

const TYPE_ICONS = {
  mention: '@',
  comment: '\uD83D\uDCAC',
  approval: '\u2705',
  assignment: '\uD83D\uDC64',
  status: '\u27A1\uFE0F',
  watcher: '\uD83D\uDC41\uFE0F',
}

export function NotificationDropdown({ open, onClose }) {
  const { notifications, unreadCount, markRead, markAllRead, dismiss, clearRead, loadNotifications } = useNotifications()
  const navigate = useNavigate()
  const ref = useRef(null)
  const [filterTab, setFilterTab] = useState('all') // JL-503: 'all' | 'unread' | 'mentions'

  useEffect(() => {
    if (open) loadNotifications()
  }, [open, loadNotifications])

  useEffect(() => {
    function handleClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) {
        onClose()
      }
    }
    function handleEscape(e) {
      if (e.key === 'Escape') onClose()
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside)
      document.addEventListener('keydown', handleEscape)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open, onClose])

  if (!open) return null

  const filteredNotifications = notifications.filter((n) => {
    if (filterTab === 'unread') return !n.is_read
    if (filterTab === 'mentions') return n.type === 'mention'
    return true
  })

  function handleClick(n) {
    markRead(n.id)
    if (n.issue_id) {
      navigate(`/issues/${n.issue_id}`)
    }
    onClose()
  }

  return (
    <div
      className="notif-dropdown"
      role="dialog"
      aria-label="Notifications"
      ref={ref}
      /* JL-298: guarantee an opaque background even if the stylesheet fails to
         load / a token is missing, so the panel is never see-through. */
      style={{ background: 'var(--jira-menu-bg, #ffffff)' }}
    >
      <div className="notif-header">
        <h3>Notifications</h3>
        <div className="notif-header-actions">
          {unreadCount > 0 && (
            <button type="button" className="notif-mark-all" onClick={markAllRead}>
              Mark all read
            </button>
          )}
          {notifications.some((n) => n.is_read) && (
            <button type="button" className="notif-clear-read" onClick={clearRead}>
              Clear read
            </button>
          )}
          <button
            type="button"
            className="notif-mark-all"
            onClick={() => { onClose(); navigate('/profile') }}
          >
            Settings
          </button>
        </div>
      </div>
      <div className="notif-tabs" role="tablist" aria-label="Filter notifications">
        {[
          { key: 'all', label: 'All' },
          { key: 'unread', label: `Unread${unreadCount > 0 ? ` (${unreadCount})` : ''}` },
          { key: 'mentions', label: 'Mentions' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={filterTab === tab.key}
            className={`notif-tab${filterTab === tab.key ? ' notif-tab--active' : ''}`}
            onClick={() => setFilterTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="notif-list">
        {filteredNotifications.length === 0 ? (
          <p className="notif-empty">
            {filterTab === 'unread' ? 'No unread notifications' : filterTab === 'mentions' ? 'No mentions' : 'No notifications'}
          </p>
        ) : (
          filteredNotifications.map((n) => (
            <div
              key={n.id}
              className={`notif-item${n.is_read ? '' : ' notif-item--unread'}`}
            >
              <button
                type="button"
                className="notif-item-main"
                onClick={() => handleClick(n)}
              >
                <span className="notif-icon">{TYPE_ICONS[n.type] || '\uD83D\uDD14'}</span>
                <div className="notif-content">
                  <span className="notif-title">{n.title}</span>
                  {n.message && <span className="notif-message">{n.message}</span>}
                  <span className="notif-time">{timeAgo(n.created_at)}</span>
                </div>
                {!n.is_read && <span className="notif-unread-dot" />}
              </button>
              <button
                type="button"
                className="notif-dismiss"
                title="Dismiss"
                aria-label={`Dismiss notification: ${n.title}`}
                onClick={() => dismiss(n.id)}
              >
                &times;
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
