import type { ConjsProps } from "@react-awesome-query-builder/antd"

// Replaces the library's antd ButtonGroup; which buttons show and when they are
// disabled follows antd/modules/widgets/core/Conjs.jsx.
function Conjunctions({
  config,
  conjunctionOptions,
  setConjunction,
  setNot,
  not,
  notLabel,
  showNot,
  readonly,
  disabled,
}: ConjsProps) {
  const options = Object.values(conjunctionOptions ?? {})
  const showConj =
    config?.settings.forceShowConj || (options.length > 1 && !disabled)
  const shownOptions = showConj
    ? options.filter((item) => !(readonly || disabled) || item.checked)
    : []
  const notShown = showNot && (readonly ? not : true)

  if (!notShown && !shownOptions.length) return null

  return (
    <div role="group" className="ct-segments">
      {notShown && (
        <Segment
          label={notLabel}
          active={!!not}
          disabled={readonly}
          onClick={() => setNot(!not)}
        />
      )}
      {shownOptions.map((item) => (
        <Segment
          key={item.id}
          label={item.label}
          active={!!item.checked}
          disabled={disabled || readonly}
          onClick={() => setConjunction(item.key)}
        />
      ))}
    </div>
  )
}

interface SegmentProps {
  label?: string
  active: boolean
  disabled?: boolean
  onClick: () => void
}

function Segment({ label, active, disabled, onClick }: SegmentProps) {
  return (
    <button
      type="button"
      className={active ? "ct-segment ct-segment--active" : "ct-segment"}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  )
}

// Material Icons, outlined, 24x24.
const ADD = "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"
const ADD_CIRCLE =
  "M13 7h-2v4H7v2h4v4h2v-4h4v-2h-4V7zm-1-5C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"
const DELETE =
  "M16 9v10H8V9h8m-1.5-6h-5l-1 1H5v2h14V4h-3.5l-1-1zM18 7H6v12c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7z"
const DRAG_INDICATOR =
  "M11 18c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2zm-2-8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0-6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm6 4c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"

const ICON_PATHS: Record<string, string> = {
  addRule: ADD,
  addSubRule: ADD,
  addSubRuleSimple: ADD,
  addGroup: ADD_CIRCLE,
  addSubGroup: ADD_CIRCLE,
  delRule: DELETE,
  delGroup: DELETE,
  delRuleGroup: DELETE,
  drag: DRAG_INDICATOR,
}

// Names for the controls that show no text; the others are named by their label.
const ICON_LABELS: Record<string, string> = {
  addSubRuleSimple: "Add rule",
  delRule: "Delete rule",
  delGroup: "Delete group",
  delRuleGroup: "Delete group",
  drag: "Drag to reorder",
}

function ActionIcon({ type }: { type: string }) {
  const path = ICON_PATHS[type]
  if (!path) return null
  const label = ICON_LABELS[type]

  return (
    <svg
      className="ct-icon"
      viewBox="0 0 24 24"
      fill="currentColor"
      role={label && "img"}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={path} />
    </svg>
  )
}

export { ActionIcon, Conjunctions }
