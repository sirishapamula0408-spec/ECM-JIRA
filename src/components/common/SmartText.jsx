import { Link } from 'react-router-dom'
import { tokenizeIssueKeys } from '../../utils/smartLinks'
import { issueHref } from '../../utils/issueRef'
import './SmartText.css'

/**
 * Render free text with JIRA-style issue keys (e.g. "JL-42") auto-linkified
 * to the issue-detail route (JL-138).
 *
 * JL-495: links go through issueHref(), so a key links to the canonical
 * /browse/KEY (JL-148). They used to go to /issues/<id> when the key was in the
 * `issues` list and /issues/<KEY> otherwise: two URL shapes for one issue,
 * and the one exception to JL-148's "every issue link goes through issueHref".
 * The `issues` list (`[{ id, key, title }]`) now only supplies the tooltip.
 *
 * Non-key text renders verbatim, unless a `renderText` render-prop is supplied
 * (used to compose with @mention rendering — see IssueDetailPage comments).
 *
 * @param {object}   props
 * @param {string}   props.text        Raw text to render.
 * @param {Array<{id:(number|string), key:string}>} [props.issues] Known issues for key→id resolution.
 * @param {(value:string, index:number)=>React.ReactNode} [props.renderText] Optional renderer for plain-text segments.
 */
export function SmartText({ text, issues, renderText }) {
  if (text == null || text === '') return null

  const byKey = new Map()
  if (Array.isArray(issues)) {
    for (const it of issues) {
      if (it && it.key != null) byKey.set(String(it.key), it)
    }
  }

  const segments = tokenizeIssueKeys(text)
  return (
    <span className="smart-text">
      {segments.map((seg, i) => {
        if (seg.type === 'issueKey') {
          const match = byKey.get(seg.key)
          const title = match?.title ? `${seg.key}: ${match.title}` : seg.key
          return (
            <Link key={i} to={issueHref({ key: seg.key })} className="smart-issue-link" title={title}>
              {seg.key}
            </Link>
          )
        }
        if (renderText) {
          return <span key={i}>{renderText(seg.value, i)}</span>
        }
        return <span key={i}>{seg.value}</span>
      })}
    </span>
  )
}

export default SmartText
