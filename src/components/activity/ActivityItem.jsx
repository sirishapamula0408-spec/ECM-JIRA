import { getActivityVisual } from '../../utils/helpers'
import { SmartText } from '../common/SmartText'
import { RelativeTime } from '../common/RelativeTime'

export function ActivityItem({ item, showTime = true }) {
  const visual = getActivityVisual(item.action)

  return (
    <li className="activity-entry">
      <span className={`activity-icon activity-icon-${visual.kind}`}>{visual.glyph}</span>
      <div className="activity-copy">
        <p>
          <strong>{item.actor}</strong> <SmartText text={item.action} />
        </p>
        {/* JL-495: created_at, as relative time with the exact time on hover.
            happened_at is free text written at insert ("Just now"), so every
            row said "Just now" forever. It stays as the fallback for rows
            that predate created_at. */}
        {showTime && (
          <small>
            <RelativeTime value={item.created_at} fallback={item.happened_at || '—'} />
          </small>
        )}
      </div>
    </li>
  )
}
