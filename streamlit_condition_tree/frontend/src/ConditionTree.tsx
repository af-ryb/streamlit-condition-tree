import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from "react"
import _ from "lodash"

import type {
  BuilderProps,
  Config,
  ImmutableTree,
  JsonGroup,
  JsonTree,
} from "@react-awesome-query-builder/antd"
import {
  Builder,
  Query,
  Utils as QbUtils,
} from "@react-awesome-query-builder/antd"
import { ConfigProvider } from "antd"
import "@react-awesome-query-builder/antd/css/styles.css"
import "./style.css"
import "@fontsource/source-sans-pro"
import { defaultConfig } from "./config"
import { deepMap } from "./utils"
import { pruneIncompleteRules } from "./prune"
import {
  antdThemeConfig,
  cssVars,
  getStreamlitTheme,
  sameTheme,
  type StreamlitTheme,
} from "./theme"

interface ConditionTreeData {
  config: Record<string, any>
  return_type: string
  tree: any | null
  placeholder: string
  always_show_buttons: boolean
  emit_complete_only: boolean
}

interface Props {
  data: ConditionTreeData
  setStateValue: (name: string, value: any) => void
  // The component's instance wrapper element. Streamlit v2 exposes the theme as
  // `--st-*` custom properties that inherit down to it (see getStreamlitTheme).
  wrapperEl: HTMLElement
}

const defaultTree: JsonGroup = {
  type: "group",
  id: QbUtils.uuid(),
}

const exportFunctions: Record<string, Function> = {
  queryString: QbUtils.queryString,
  mongodb: QbUtils.mongodbFormat,
  sql: QbUtils.sqlFormat,
  spel: QbUtils.spelFormat,
  elasticSearch: QbUtils.elasticSearchFormat,
  jsonLogic: QbUtils.jsonLogicFormat,
}

const formatTree = (tree: any) => {
  tree.id = QbUtils.uuid()
  if (tree.children) {
    tree.children1 = tree.children
    delete tree.children
    tree.children1.forEach(formatTree)
  }
}

const unformatTree = (tree: any) => {
  delete tree.id
  if (tree.children1) {
    tree.children = tree.children1
    delete tree.children1
    tree.children.forEach(unformatTree)
  }
}

const parseJsCodeFromPython = (v: string) => {
  const JS_PLACEHOLDER = "::JSCODE::"

  let funcReg = new RegExp(
    `${JS_PLACEHOLDER}\\s*((function|class)\\s*.*)\\s*${JS_PLACEHOLDER}`
  )

  let match = funcReg.exec(v)

  if (match) {
    const funcStr = match[1]
    // eslint-disable-next-line
    return new Function("return " + funcStr)()
  } else {
    return v
  }
}

// Signature that moves when the set of field names changes OR when any field's
// selectable options (listValues / treeValues) change — the field properties
// dash_app mutates at runtime via cross-filtering, narrowing one field's options
// based on another's value. Encoded as a JSON array of [name, options] pairs so
// the encoding is unambiguous (no separator can collide) and only plain option
// data is serialized — it can't throw on JsCode/non-serializable field values.
const fieldsSignature = (fields: Record<string, any> = {}): string =>
  JSON.stringify(
    Object.keys(fields)
      .sort()
      .map((k) => {
        const fs = fields[k]?.fieldSettings
        return [k, fs?.treeValues ?? fs?.listValues ?? null]
      })
  )

function ConditionTree({ data, setStateValue, wrapperEl }: Props) {
  // Initialize config once from first render's data
  const [config, setConfig] = useState<Config>(() => {
    let userConfig = deepMap(data.config, parseJsCodeFromPython)
    return _.merge({}, defaultConfig, userConfig)
  })

  // Initialize tree once
  const [tree, setTree] = useState<ImmutableTree>(() => {
    let initialTree = QbUtils.loadTree(defaultTree)
    if (data.tree != null) {
      try {
        let inputTree = data.tree
        formatTree(inputTree)
        initialTree = QbUtils.checkTree(
          QbUtils.loadTree(inputTree),
          config
        )
      } catch (error) {
        console.error(error)
      }
    }
    return initialTree
  })

  // Track return_type via ref so debounced function always sees latest
  const returnTypeRef = useRef(data.return_type)
  returnTypeRef.current = data.return_type

  // When emit_complete_only is on, only rules that contribute a predicate are
  // emitted, and identical successive emits are suppressed — so picking a field
  // without a value yet doesn't trigger a Streamlit rerun/flicker.
  const emitCompleteOnly = !!data.emit_complete_only
  const lastEmittedRef = useRef<string | null>(null)

  // While a value-selection dropdown is open, hold emits and remember the latest
  // tree; flush once on close (see the popup observer effect below). Stops a
  // rerun firing on every option toggle while the user is still picking.
  const popupOpenRef = useRef(false)
  const pendingTreeRef = useRef<ImmutableTree | null>(null)

  // Send the (optionally pruned) tree + exported value back to Python. `cfg`
  // lets callers that just rebuilt the config (the field-keys effect) pass the
  // fresh config instead of the stale closed-over one.
  const sendValue = useCallback(
    (immutableTree: ImmutableTree, cfg?: Config) => {
      if (emitCompleteOnly && popupOpenRef.current) {
        // A selection popup is open — defer until it closes (flushed there).
        pendingTreeRef.current = immutableTree
        return
      }
      pendingTreeRef.current = null
      const c = cfg || config
      const exportFunc = exportFunctions[returnTypeRef.current]
      const exportValue = exportFunc ? exportFunc(immutableTree, c) : ""

      let outputTree: any = QbUtils.getTree(immutableTree)
      if (emitCompleteOnly) outputTree = pruneIncompleteRules(outputTree, c)
      unformatTree(outputTree)

      if (emitCompleteOnly) {
        // Suppress the round-trip (hence the rerun) when nothing that yields a
        // predicate actually changed.
        const sig = JSON.stringify(outputTree) + " " + exportValue
        if (sig === lastEmittedRef.current) return
        lastEmittedRef.current = sig
      }

      setStateValue("output_tree", outputTree)
      setStateValue("value", exportValue)
    },
    [config, setStateValue, emitCompleteOnly]
  )

  // Re-apply config when the field config changes — either the set of field
  // names, or a field's selectable options (listValues/treeValues). The latter
  // lets a host app narrow a field's options via cross-filtering and have the
  // widget pick them up live, without remounting (which would race the initial
  // emit against the re-seeded tree and could drop rules). See fieldsSignature.
  const prevFieldsSigRef = useRef(fieldsSignature(data.config?.fields))

  useEffect(() => {
    const currentSig = fieldsSignature(data.config?.fields)
    if (currentSig !== prevFieldsSigRef.current) {
      prevFieldsSigRef.current = currentSig

      const userConfig = deepMap(data.config, parseJsCodeFromPython)
      const newConfig = _.merge({}, defaultConfig, userConfig)
      setConfig(newConfig)

      const checkedTree = QbUtils.checkTree(tree, newConfig)
      setTree(checkedTree)

      // Send sanitized values to Python with the freshly-built config.
      sendValue(checkedTree, newConfig)
    }
  })

  const debouncedSendValue = useMemo(
    () => _.debounce(sendValue, 300),
    [sendValue]
  )

  // Cleanup debounce on unmount
  useEffect(() => {
    return () => debouncedSendValue.cancel()
  }, [debouncedSendValue])

  // Send initial value on mount
  useEffect(() => {
    sendValue(tree)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Apply CSS class for single-child rule groups (after each render)
  useEffect(() => {
    document
      .querySelectorAll(
        ".rule_group>.group--children:has(> :nth-child(1):last-child)"
      )
      .forEach((x) => x.classList.add("single-child"))
  })

  // Read theme from Streamlit CSS variables, and keep it in sync when the
  // user toggles Streamlit's theme (no remount needed).
  const [theme, setTheme] = useState<StreamlitTheme>(() =>
    getStreamlitTheme(wrapperEl)
  )

  useEffect(() => {
    const refresh = () =>
      setTheme((prev) => {
        const next = getStreamlitTheme(wrapperEl)
        return sameTheme(prev, next) ? prev : next
      })

    // Streamlit updates CSS variables / classes on the root, body, the .stApp
    // container and the component's own wrapper when the active theme changes.
    const observer = new MutationObserver(refresh)
    const attributeFilter = ["style", "class", "data-theme"]
    const targets = [
      document.documentElement,
      document.body,
      document.querySelector(".stApp"),
      wrapperEl,
      wrapperEl.parentElement,
    ]
    targets.forEach(
      (el) => el && observer.observe(el, { attributes: true, attributeFilter })
    )

    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    mq.addEventListener("change", refresh)

    return () => {
      observer.disconnect()
      mq.removeEventListener("change", refresh)
    }
  }, [wrapperEl])

  const themeConfig = useMemo(() => antdThemeConfig(theme), [theme])

  // While a value-selection dropdown (antd Select) is open inside the widget,
  // hold emits and flush once when it closes — so scrolling / picking several
  // options in a multi-select popup doesn't fire a Streamlit rerun on every
  // toggle. Only active under emit_complete_only. Keyed off `.ant-select-open`
  // on the in-tree trigger (the dropdown panel itself is portaled out of our
  // subtree, so we can't observe it directly).
  useEffect(() => {
    if (!emitCompleteOnly) return
    const handle = () => {
      const open = !!wrapperEl.querySelector(".ant-select-open")
      if (open === popupOpenRef.current) return
      popupOpenRef.current = open
      if (!open && pendingTreeRef.current) {
        const pending = pendingTreeRef.current
        pendingTreeRef.current = null
        debouncedSendValue.cancel()
        sendValue(pending)
      }
    }
    const observer = new MutationObserver(handle)
    observer.observe(wrapperEl, {
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    })
    return () => observer.disconnect()
  }, [wrapperEl, emitCompleteOnly, sendValue, debouncedSendValue])

  const onChange = useCallback(
    (immutableTree: ImmutableTree) => {
      setTree(immutableTree)
      // Remember the latest tree so a popup-close flush has it even before the
      // debounce fires.
      pendingTreeRef.current = immutableTree
      debouncedSendValue(immutableTree)
    },
    [debouncedSendValue]
  )

  const renderBuilder = useCallback(
    (props: BuilderProps) => (
      <div className="query-builder-container">
        <div
          className={
            "query-builder " +
            (data.always_show_buttons ? "" : "qb-lite")
          }
        >
          <Builder {...props} />
        </div>
      </div>
    ),
    [data.always_show_buttons]
  )

  const treeData = QbUtils.getTree(tree)
  const empty = !treeData.children1 || !treeData.children1.length

  return (
    <div style={cssVars(theme)}>
      <ConfigProvider theme={themeConfig}>
        <Query
          {...config}
          value={tree}
          onChange={onChange}
          renderBuilder={renderBuilder}
        />
        <p>{empty && data.placeholder}</p>
      </ConfigProvider>
    </div>
  )
}

export default ConditionTree
