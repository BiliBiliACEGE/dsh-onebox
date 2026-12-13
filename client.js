/**
 * DSH 万宝箱 (dsh-onebox) — browser half.
 *
 * The four units run inside one factory, each materialized in its own IIFE so
 * their module-level bindings stay private. Slots, locale namespaces and API
 * routes keep the names the source plugins used, which is what lets the merged
 * bundle stay a drop-in replacement for them.
 *
 * On top of them sits one concern the units do not own: the feature switches.
 * A switched-off unit is simply not mounted, so its slots, styles and timers go
 * away with it instead of being hidden behind CSS.
 */
window.__ModuleLoader__.load({
  id: 'dsh-onebox',
  factory(require) {
    'use strict'

    // ==================================================================
    // Unit: Workspace directory switcher
    // Source: cwd-switcher/client.js
    // ==================================================================
    const cwdSwitcher = (() => {
      'use strict'
      const React = require('react')
      const h = React.createElement
      const { useState, useEffect, useRef, useCallback } = React

      // ==================================================================
      // Locale
      // ==================================================================
      const NS = 'cwdSwitcher'
      const en = {
        'action.title': 'Workspace directory',
        'dialog.title': 'Workspace directory',
        'dialog.session': 'Task: {id}',
        'dialog.current': 'Current directory',
        'dialog.loading': 'Reading…',
        'dialog.scope': 'The change applies to this task only; running shells keep their own directories.',
        'dialog.path': 'New directory',
        'dialog.pathPlaceholder': 'Absolute path, e.g. D:\\projects\\demo',
        'dialog.pick': 'Browse…',
        'dialog.open': 'Open folder',
        'dialog.opening': 'Opening…',
        'dialog.opened': 'Opened {path}.',
        'dialog.openFailed': 'Could not open the folder: {message}',
        'dialog.openNote': 'Opens the directory in effect now. The shell’s own “open folder” control reads the task’s original project and can fail once a project has moved.',
        'dialog.apply': 'Change',
        'dialog.cancel': 'Close',
        'dialog.recents': 'Recently used (click to fill)',
        'dialog.unset': 'None',
        'dialog.busy': 'Applying…',
        'dialog.applied': 'The directory is now {path}.',
        'dialog.same': 'That is already the current directory.',
        'dialog.missing': 'This task’s directory no longer exists: {path}. It may have been moved, renamed, or deleted. That is also why the shell’s own “open folder” control fails here — it reads the task’s original project, not the directory in effect. “Open folder” above opens the directory actually in use; setting a new one below repairs the task (it does not change the task’s Workspace group — use the “Unassigned tasks” panel for that).',
        'error.read': 'Could not read the current directory',
        'error.apply': 'Could not change the directory',
        'error.pick': 'Could not open the directory picker',
        'error.empty': 'Enter or pick a directory first.',
        'error.notFound': 'The directory does not exist.',
        'error.invalid': 'The path is not a usable absolute directory.',
        'error.unavailable': 'The session or directory is currently unavailable.',
        'error.detail': 'Details: {message}',
        'panel.title': 'Unassigned tasks',
        'panel.intro': 'These tasks belong to no Workspace group, usually because their recorded directory was moved, renamed, or deleted, or a workspace.json path changed. Claiming registers a task’s recorded directory as a Workspace (when it still exists) and moves the task into that group.',
        'panel.note': 'Grouping reads the task’s recorded directory (its original project); changing the working directory in the header dialog does not re-group a task.',
        'panel.empty': 'Nothing is unassigned right now.',
        'panel.count': '{total} unassigned task(s)',
        'panel.refresh': 'Refresh',
        'panel.loading': 'Scanning…',
        'panel.error': 'The scan failed: {message}',
        'panel.errorUnknown': 'unexpected response',
        'panel.timeout': 'The scan took too long and was cancelled. Try again.',
        'panel.claim': 'Claim {count} task(s)',
        'panel.claimOne': 'Claim this task',
        'panel.claiming': 'Claiming…',
        'panel.confirmTitle': 'Claim {count} task(s) into:',
        'panel.confirmYes': 'Claim',
        'panel.confirmNo': 'Cancel',
        'panel.claimed': 'Moved {claimed} task(s) into “{title}”.',
        'panel.claimFailed': 'Claimed {claimed}, failed {failed}:',
        'panel.claimError': 'Claim failed: {message}',
        'panel.claimNoneCreated': 'Nothing could be moved, but the directory was registered as a new Workspace “{title}”.',
        'panel.dismiss': 'Dismiss',
        'panel.missing': 'Recorded directory missing — the task can be claimed once that directory exists again; meanwhile open the task and set a new working directory in the dialog.',
        'panel.noRecord': 'This task records no original directory, so it cannot be claimed here. Open it and set a working directory.',
        'panel.newWorkspace': 'Directory exists — claiming will register it as a new Workspace.',
        'panel.ownedBy': 'A Workspace already owns this directory: {title}.',
        'panel.open': 'Open',
        'panel.selectGroup': 'Select every task in this folder',
        'panel.selectAll': 'Select all',
        'panel.selectAllClaimable': 'Only claimable',
        'panel.clearSelection': 'Clear',
        'panel.selected': '{count} selected',
        'panel.claimSelected': 'Claim selected ({count})',
        'panel.claimAll': 'Claim everything',
        'panel.confirmSelected': 'The tasks you selected',
        'panel.confirmMore': '{groups} folder(s), {count} task(s):',
        'panel.claimAllDone': 'Moved {claimed} task(s) into {groups} Workspace(s).',
        'panel.nothingClaimable': 'No task can be claimed: every recorded folder is missing or unrecorded.',
        'panel.skipped': 'Skipped {count} task(s) whose folder is missing or unrecorded.',
        'panel.remove': 'Delete',
        'panel.removeSelected': 'Delete selected ({count})',
        'panel.confirmRemoveTitle': 'Delete {count} task(s) permanently?',
        'panel.confirmRemoveBody': 'Their logs go to the Recycle bin bundle’s session bin, which can restore them. This cannot be undone from here.',
        'panel.confirmRemoveYes': 'Delete',
        'panel.removed': 'Deleted {count} task(s).',
        'panel.removeFailed': 'Deleted {removed}, failed {failed}:',
        'panel.removeError': 'Delete failed: {message}',
        'panel.removeUnavailable': 'Deletion needs the installed “session-recycle-bin” bundle; it is not reachable.',
      }
      const zh = {
        'action.title': '工作区目录',
        'dialog.title': '工作区目录',
        'dialog.session': '任务：{id}',
        'dialog.current': '当前目录',
        'dialog.loading': '读取中…',
        'dialog.scope': '更改只对当前任务生效；正在运行的终端保持各自的目录。',
        'dialog.path': '新目录',
        'dialog.pathPlaceholder': '绝对路径，例如 D:\\projects\\demo',
        'dialog.pick': '浏览…',
        'dialog.open': '打开文件夹',
        'dialog.opening': '打开中…',
        'dialog.opened': '已打开 {path}。',
        'dialog.openFailed': '无法打开文件夹：{message}',
        'dialog.openNote': '打开的是当前生效的目录。系统自带的“打开文件夹”读的是任务的原始项目目录，项目移动后会失败。',
        'dialog.apply': '更改',
        'dialog.cancel': '关闭',
        'dialog.recents': '最近使用（点击填入）',
        'dialog.unset': '未设置',
        'dialog.busy': '应用中…',
        'dialog.applied': '目录已更改为 {path}。',
        'dialog.same': '这已经是当前目录。',
        'dialog.missing': '该任务的目录已不存在：{path}。它可能已被移动、重命名或删除——这也是系统自带的“打开文件夹”在这里失败的原因（它读的是任务的原始项目，而不是当前生效的目录）。上方的“打开文件夹”打开的是真正在用的目录；在下方设置新目录可修复该任务（不会改变它所在的工作区分组，分组调整请使用「未分配任务」面板）。',
        'error.read': '无法读取当前目录',
        'error.apply': '无法更改目录',
        'error.pick': '无法打开目录选择器',
        'error.empty': '请先输入或选择一个目录。',
        'error.notFound': '该目录不存在。',
        'error.invalid': '路径不是可用的绝对目录。',
        'error.unavailable': '该任务或目录当前不可用。',
        'error.detail': '详情：{message}',
        'panel.title': '未分配任务',
        'panel.intro': '这些任务不属于任何工作区分组，通常是其记录目录被移动、重命名或删除，或 workspace.json 中的路径被修改所致。认领会把任务的记录目录注册为工作区（若该目录仍存在），并将任务移入该分组。',
        'panel.note': '分组依据是任务记录的目录（原始项目）；在标题栏对话框中更改工作目录不会重新分组。',
        'panel.empty': '当前没有未分配的任务。',
        'panel.count': '共 {total} 个未分配任务',
        'panel.refresh': '刷新',
        'panel.loading': '扫描中…',
        'panel.error': '扫描失败：{message}',
        'panel.errorUnknown': '响应异常',
        'panel.timeout': '扫描耗时过长，已取消，请重试。',
        'panel.claim': '认领 {count} 个任务',
        'panel.claimOne': '认领此任务',
        'panel.claiming': '认领中…',
        'panel.confirmTitle': '将 {count} 个任务认领到：',
        'panel.confirmYes': '认领',
        'panel.confirmNo': '取消',
        'panel.claimed': '已将 {claimed} 个任务移入“{title}”。',
        'panel.claimFailed': '已认领 {claimed} 个，失败 {failed} 个：',
        'panel.claimError': '认领失败：{message}',
        'panel.claimNoneCreated': '未能移动任何任务，但该目录已注册为新工作区“{title}”。',
        'panel.dismiss': '关闭提示',
        'panel.missing': '记录目录已不存在——该目录重新存在后即可认领；也可先打开该任务，在对话框中设置新的工作目录。',
        'panel.noRecord': '该任务没有记录原始目录，无法在此认领；请打开它并设置工作目录。',
        'panel.newWorkspace': '目录存在——认领将把它注册为新工作区。',
        'panel.ownedBy': '已有工作区拥有此目录：{title}。',
        'panel.open': '打开',
        'panel.selectGroup': '选择此目录下的全部任务',
        'panel.selectAll': '全选',
        'panel.selectAllClaimable': '仅可选认领的',
        'panel.clearSelection': '清除选择',
        'panel.selected': '已选 {count} 个',
        'panel.claimSelected': '认领所选（{count}）',
        'panel.claimAll': '一键全部认领',
        'panel.confirmSelected': '你所选的任务',
        'panel.confirmMore': '{groups} 个目录、{count} 个任务：',
        'panel.claimAllDone': '已将 {claimed} 个任务移入 {groups} 个工作区。',
        'panel.nothingClaimable': '没有可认领的任务：所有记录目录都不存在或缺失。',
        'panel.skipped': '已跳过 {count} 个目录不存在或未记录的任务。',
        'panel.remove': '删除',
        'panel.removeSelected': '删除所选（{count}）',
        'panel.confirmRemoveTitle': '确定永久删除 {count} 个任务？',
        'panel.confirmRemoveBody': '日志会移入「会话回收站」插件的会话回收目录，可从那里恢复；在这里无法撤销。',
        'panel.confirmRemoveYes': '删除',
        'panel.removed': '已删除 {count} 个任务。',
        'panel.removeFailed': '已删除 {removed} 个，失败 {failed} 个：',
        'panel.removeError': '删除失败：{message}',
        'panel.removeUnavailable': '删除需要已安装的「会话回收站」插件，当前不可达。',
      }

      // ==================================================================
      // Styles — host theme tokens only (scrim and shadow follow the host modal pattern)
      // ==================================================================
      const CSS = `
  .cws-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:28px;
    padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);
    background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);
    font-size:calc(13px + var(--dsh-content-font-delta,0px));line-height:1;cursor:pointer;font-family:inherit}
  .cws-btn:hover{background:var(--dsw-alias-bg-layer-2)}
  .cws-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
  .cws-btn[data-kind=ghost]{border-color:transparent;background:transparent}
  .cws-btn[data-kind=ghost]:hover{background:var(--dsw-alias-bg-layer-2)}
  .cws-btn[data-kind=danger]{border-color:var(--dsw-alias-state-error-primary);
    color:var(--dsw-alias-state-error-primary);background:transparent}
  .cws-btn[data-kind=danger]:hover{background:var(--dsw-alias-bg-layer-2)}
  .cws-btn[disabled]{opacity:.45;cursor:default}
  .cws-header-btn{width:28px;height:28px;font-size:calc(13px + var(--dsh-content-font-delta,0px));
    padding:0;border-radius:6px;border:none;background:transparent;
    color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));cursor:pointer;
    display:inline-flex;align-items:center;justify-content:center}
  @media (hover:hover){.cws-header-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}}
  .cws-header-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
  .cws-backdrop{position:fixed;inset:0;z-index:2147482000;display:flex;align-items:center;
    justify-content:center;padding:16px;background:rgba(0,0,0,.35)}
  .cws-modal{width:min(480px,100%);max-height:calc(100vh - 48px);overflow:auto;border-radius:12px;padding:18px;
    display:flex;flex-direction:column;
    gap:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-overlay);
    color:var(--dsw-alias-label-primary);box-shadow:0 16px 48px rgba(0,0,0,.28)}
  .cws-modal h2{margin:0;font-size:15px;font-weight:600}
  .cws-session{font-size:11px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));
    font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-top:-6px}
  .cws-label{font-size:12px;color:var(--dsw-alias-label-secondary)}
  .cws-hint{font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
  .cws-current{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;
    border-radius:8px;padding:8px 10px;background:var(--dsw-alias-bg-layer-2);
    overflow-wrap:anywhere;user-select:all;flex:1;min-width:0}
  .cws-current-row{display:flex;gap:8px;align-items:flex-start}
  .cws-row{display:flex;gap:8px;align-items:stretch}
  .cws-input{flex:1;min-width:0;height:32px;padding:0 10px;border-radius:8px;
    border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);
    color:var(--dsw-alias-label-primary);font-size:13px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
  .cws-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
  .cws-note{font-size:12px;color:var(--dsw-alias-label-secondary);border-radius:8px;padding:8px 10px;
    background:var(--dsw-alias-bg-layer-2);white-space:pre-line;overflow-wrap:anywhere}
  .cws-note[data-tone=error]{color:var(--dsw-alias-state-error-primary);border:1px solid var(--dsw-alias-state-error-primary)}
  .cws-note[data-tone=ok]{color:var(--dsw-alias-state-success-primary);border:1px solid var(--dsw-alias-state-success-primary)}
  .cws-recents{display:flex;flex-direction:column;gap:4px}
  .cws-recent{display:flex;width:100%;align-items:center;gap:6px;padding:6px 10px;border:none;border-radius:6px;
    background:transparent;color:var(--dsw-alias-label-primary);font-size:12px;cursor:pointer;
    font-family:ui-monospace,SFMono-Regular,Menlo,monospace;text-align:start;overflow-wrap:anywhere}
  .cws-recent:hover,.cws-recent:focus-visible{background:var(--dsw-alias-bg-layer-2);outline:none}
  .cws-modal-foot{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
  .cws-panel{display:flex;flex-direction:column;height:100%;overflow:auto;
    background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
  .cws-panel-inner{width:100%;max-width:760px;margin:0 auto;padding-bottom:24px}
  .cws-panel-head{display:flex;align-items:center;justify-content:space-between;gap:12px;
    padding:14px 18px 6px}
  .cws-panel-head h1{margin:0;font-size:16px;font-weight:600}
  .cws-panel-intro{padding:0 18px 10px;font-size:12px;line-height:1.55;
    color:var(--dsw-alias-label-secondary)}
  .cws-panel-note{margin:0 18px 12px;font-size:11px;line-height:1.5;border-radius:8px;padding:8px 10px;
    background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
  .cws-panel-status{margin:0 18px 12px}
  .cws-group{margin:0 18px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;
    background:var(--dsw-alias-bg-layer-1);overflow:hidden}
  .cws-group-head{display:flex;align-items:center;justify-content:space-between;gap:10px;
    padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l1)}
  .cws-group-dir{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;
    overflow-wrap:anywhere;user-select:all}
  .cws-group-badge{flex:none;font-size:11px;border-radius:6px;padding:3px 8px;
    background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
  .cws-group-badge[data-tone=error]{color:var(--dsw-alias-state-error-primary)}
  .cws-group-sessions{display:flex;flex-direction:column;gap:6px;padding:10px 12px}
  .cws-session-row{display:flex;align-items:center;justify-content:space-between;gap:10px}
  .cws-session-main{display:flex;flex-direction:column;gap:2px;min-width:0}
  .cws-session-title{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
  .cws-session-id{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;
    color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));display:block}
  .cws-group-foot{display:flex;align-items:center;gap:8px;justify-content:flex-end;flex-wrap:wrap;
    padding:10px 12px;border-top:1px solid var(--dsw-alias-border-l1)}
  .cws-confirm{flex:1;min-width:0;font-size:12px;color:var(--dsw-alias-label-secondary);
    font-family:ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere}
  .cws-panel-empty{padding:28px 18px;font-size:13px;color:var(--dsw-alias-label-secondary)}
  .cws-panel-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;
    margin:0 18px 12px;padding:10px 12px;border-radius:10px;
    border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
  .cws-check{display:inline-flex;align-items:center;gap:8px;min-width:0;font-size:12px;
    color:var(--dsw-alias-label-primary);user-select:none}
  .cws-box{width:14px;height:14px;margin:0;flex:none;cursor:pointer;
    accent-color:var(--dsw-alias-brand-primary)}
  .cws-box[disabled]{cursor:default;opacity:.5}
  .cws-session-check{flex:none;padding-top:2px}
  .cws-session-row[data-selected=true]{background:var(--dsw-alias-bg-layer-2);border-radius:6px}
  .cws-toolbar-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:8px;flex-wrap:wrap}
  `

      const STYLE_ID = 'cws-styles'
      function insertStyles() {
        const previous = document.getElementById(STYLE_ID)
        if (previous) previous.remove()
        const el = document.createElement('style')
        el.id = STYLE_ID
        el.textContent = CSS
        document.head.appendChild(el)
        return () => {
          if (el.parentNode) el.parentNode.removeChild(el)
        }
      }

      // ==================================================================
      // Recents — browser-local, most recent first
      // ==================================================================
      const STORE_KEY = 'local-cw**@local/cwd-switcher'
      const recentsListeners = new Set()
      let recentsCache = null

      function readRecents() {
        if (recentsCache) return recentsCache
        let list = []
        try {
          const parsed = JSON.parse(window.localStorage.getItem(STORE_KEY) || '[]')
          if (Array.isArray(parsed)) list = parsed.filter((it) => typeof it === 'string' && it.length > 0)
        } catch (error) {
          console.log('recents unreadable, starting empty:', error && error.message)
        }
        recentsCache = list
        return list
      }

      function pushRecent(path) {
        const next = [path, ...readRecents().filter((it) => it !== path)].slice(0, 8)
        recentsCache = next
        try {
          window.localStorage.setItem(STORE_KEY, JSON.stringify(next))
        } catch (error) {
          console.log('recents not persisted:', error && error.message)
        }
        for (const fn of Array.from(recentsListeners)) fn()
      }

      function subscribeRecents(fn) {
        recentsListeners.add(fn)
        return () => recentsListeners.delete(fn)
      }

      function useRecents() {
        const [items, setItems] = useState(readRecents)
        useEffect(() => subscribeRecents(() => setItems(readRecents())), [])
        return items
      }

      // ==================================================================
      // Host routes
      // ==================================================================
      async function postJson(path, payload, signal) {
        const response = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal,
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      }

      /** Map the host error codes to this plugin's localized copy; the raw message becomes a detail line. */
      function describeResult(result, t, contextKey) {
        if (result && result.ok === true) return null
        const fallback = t(contextKey)
        if (!result || !result.error) return fallback
        const code = String(result.error.code || '')
        const message = String(result.error.message || '')
        let text = fallback
        if (/NOT_FOUND/i.test(code) || /does not exist/i.test(message)) text = t('error.notFound')
        else if (/INVALID/i.test(code)) text = t('error.invalid')
        else if (/UNAVAILABLE|not-found|session\/|agents/i.test(code) || /unavailable|not attached|not available/i.test(message)) {
          text = t('error.unavailable')
        }
        return message ? `${text}\n${t('error.detail', { message })}` : text
      }

      // ==================================================================
      // Glyph — folder with an arrow out (move), readable at 28px
      // ==================================================================
      function FolderGlyph({ size = 15 }) {
        return h(
          'svg',
          {
            viewBox: '0 0 16 16',
            width: size,
            height: size,
            'aria-hidden': true,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            style: { display: 'block' },
          },
          h('path', { d: 'M1.8 4.4c0-.7.5-1.2 1.2-1.2h2.3l1.4 1.6h6.3c.7 0 1.2.5 1.2 1.2v6.6c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2z' }),
          h('path', { d: 'M5.6 9.3h4.6' }),
          h('path', { d: 'M8.6 7.4l1.8 1.9-1.8 1.9' }),
          h('path', { d: 'M12.2 9.3h-.6' }),
        )
      }

      // Panel glyph: rows falling into a bracket — distinct from the header's
      // folder button so the two entries do not read as the same control.
      function UnassignedGlyph({ size = 16 }) {
        return h(
          'svg',
          {
            viewBox: '0 0 16 16',
            width: size,
            height: size,
            'aria-hidden': true,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            style: { display: 'block' },
          },
          h('path', { d: 'M2.2 3.4h6.4M2.2 6.6h4.4M2.2 9.8h6.4' }),
          h('path', { d: 'M13.4 2.6v10.8' }),
          h('path', { d: 'M11.6 13.4h3.2' }),
        )
      }

      // A real checkbox element. Wrapping an input in a <label> forwards clicks
      // from anywhere in the label to the input, which made "uncheck exactly this
      // one row" ambiguous; every box here is the control itself, so a click
      // toggles exactly the row it is drawn on. The `indeterminate` flag is a DOM
      // property with no attribute, so it is asserted after each render.
      function CheckBox({ checked, indeterminate = false, disabled = false, label, title, onChange }) {
        const ref = useRef(null)
        useEffect(() => {
          if (ref.current !== null) ref.current.indeterminate = indeterminate === true && checked !== true
        }, [indeterminate, checked])
        return h('input', {
          ref,
          type: 'checkbox',
          className: 'cws-box',
          checked: checked === true,
          disabled: disabled === true,
          'aria-label': label,
          ...(title === undefined ? {} : { title }),
          onChange,
        })
      }

      // ==================================================================
      // Unassigned panel — list, cluster, select, claim
      // ==================================================================
      function UnassignedPanel({ t, open }) {
        const [state, setState] = useState({ kind: 'loading' }) // loading | ready | error
        const [selected, setSelected] = useState(() => new Set())
        const [busy, setBusy] = useState(false)
        const [confirm, setConfirm] = useState(null) // null | { kind: 'group'|'selected'|'all', dir? }
        const [result, setResult] = useState(null) // { tone, text, lines } panel-level, survives the auto rescan
        const controllerRef = useRef(null)
        const scanSeq = useRef(0)

        const scan = useCallback(
          (options = {}) => {
            if (options.clearResult !== false) setResult(null)
            const seq = ++scanSeq.current
            if (controllerRef.current !== null) controllerRef.current.abort()
            const controller = new AbortController()
            controllerRef.current = controller
            const timeout = window.setTimeout(() => controller.abort(), 30000)
            if (options.soft !== true) setState({ kind: 'loading' })
            postJson('./api/local-cwd/scan', {}, controller.signal)
              .then((payload) => {
                window.clearTimeout(timeout)
                if (seq !== scanSeq.current) return
                controllerRef.current = null
                if (payload && payload.ok === true && Array.isArray(payload.groups)) {
                  setState({ kind: 'ready', groups: payload.groups, total: payload.total })
                  // Drop selections whose task is no longer unassigned (claimed,
                  // archived, or gone) so the counter never overstates.
                  const alive = new Set()
                  for (const group of payload.groups) for (const session of group.sessions) alive.add(session.id)
                  setSelected((previous) => {
                    const next = new Set()
                    for (const id of previous) if (alive.has(id)) next.add(id)
                    return next.size === previous.size ? previous : next
                  })
                } else if (payload && payload.ok === false && payload.error) {
                  setState({ kind: 'error', message: String(payload.error.message || payload.error.code || t('panel.errorUnknown')) })
                } else {
                  setState({ kind: 'error', message: t('panel.errorUnknown') })
                }
              })
              .catch((error) => {
                window.clearTimeout(timeout)
                if (seq !== scanSeq.current) return
                controllerRef.current = null
                const message = error && error.name === 'AbortError' ? t('panel.timeout') : String((error && error.message) || error)
                setState({ kind: 'error', message })
              })
          },
          [t],
        )

        useEffect(() => {
          scan()
          return () => {
            scanSeq.current += 1
            if (controllerRef.current !== null) controllerRef.current.abort()
          }
        }, [scan])

        const groups = state.kind === 'ready' ? state.groups : []
        const claimableOf = (group) => group.dir !== '' && group.exists === true
        const claimable = groups.filter(claimableOf)
        const claimableCount = claimable.reduce((sum, group) => sum + group.sessions.length, 0)
        const titleOf = (sessionId) => {
          for (const group of groups) {
            for (const session of group.sessions) if (session.id === sessionId) return session.title
          }
          return undefined
        }

        const selectedEntries = () =>
          claimable
            .map((group) => {
              const ids = group.sessions.filter((session) => selected.has(session.id)).map((session) => session.id)
              return ids.length === 0 ? null : { dir: group.dir, sessionIds: ids }
            })
            .filter((entry) => entry !== null)

        const allEntries = () => claimable.map((group) => ({ dir: group.dir, sessionIds: group.sessions.map((s) => s.id) }))

        /** Every selected Session, claimable folder or not — deletion does not care about the folder. */
        const selectedIds = () => {
          const ids = []
          for (const group of groups) {
            for (const session of group.sessions) if (selected.has(session.id)) ids.push(session.id)
          }
          return ids
        }

        const selectableIds = []
        for (const group of groups) for (const session of group.sessions) selectableIds.push(session.id)
        const selectableCount = selectableIds.length
        const selectableSelectedCount = selectableIds.reduce((sum, id) => (selected.has(id) ? sum + 1 : sum), 0)
        const allSelectableSelected = selectableCount > 0 && selectableSelectedCount === selectableCount
        const someSelected = selectableSelectedCount > 0 && !allSelectableSelected

        const toggleSession = (sessionId) =>
          setSelected((previous) => {
            const next = new Set(previous)
            if (next.has(sessionId)) next.delete(sessionId)
            else next.add(sessionId)
            return next
          })

        const toggleGroup = (group) =>
          setSelected((previous) => {
            const ids = group.sessions.map((session) => session.id)
            const every = ids.length > 0 && ids.every((id) => previous.has(id))
            const next = new Set(previous)
            for (const id of ids) {
              if (every) next.delete(id)
              else next.add(id)
            }
            return next
          })

        /** Select every listed task; selection is independent of claimability. */
        const selectAll = () =>
          setSelected(() => {
            const next = new Set()
            for (const group of groups) for (const session of group.sessions) next.add(session.id)
            return next
          })

        const selectAllClaimable = () =>
          setSelected(() => {
            const next = new Set()
            for (const group of claimable) for (const session of group.sessions) next.add(session.id)
            return next
          })

        /** Claim every entry in order, aggregating the Host's own per-Session report. */
        const claimEntries = async (entries) => {
          setConfirm(null)
          setBusy(true)
          setResult(null)
          let claimedCount = 0
          let groupsDone = 0
          const lines = []
          const describe = (error) => (error && error.name === 'AbortError' ? t('panel.timeout') : String((error && error.message) || error))
          for (const entry of entries) {
            const controller = new AbortController()
            const timeout = window.setTimeout(() => controller.abort(), 60000)
            try {
              const payload = await postJson(
                './api/local-cwd/claim',
                { path: entry.dir, sessionIds: entry.sessionIds },
                controller.signal,
              )
              window.clearTimeout(timeout)
              if (payload && payload.ok === true) {
                const okList = Array.isArray(payload.claimed) ? payload.claimed : []
                claimedCount += okList.length
                if (okList.length > 0) groupsDone += 1
                const failedHere = Array.isArray(payload.failed) ? payload.failed : []
                for (const item of failedHere) {
                  lines.push(`${titleOf(item.sessionId) || item.sessionId} — ${String(item.reason || '')}`)
                }
                // The Host registers the Workspace before attaching, so a folder
                // whose every attach failed still left a durable record behind.
                if (okList.length === 0 && failedHere.length > 0 && payload.workspaceCreated === true) {
                  lines.push(t('panel.claimNoneCreated', { title: payload.workspaceTitle || payload.path }))
                }
              } else {
                const detail = payload && payload.error ? String(payload.error.message || payload.error.code || '') : t('panel.errorUnknown')
                lines.push(`${entry.dir} — ${detail}`)
              }
            } catch (error) {
              window.clearTimeout(timeout)
              lines.push(`${entry.dir} — ${describe(error)}`)
            }
          }
          if (lines.length > 0) {
            setResult({
              tone: 'error',
              text: claimedCount > 0 ? t('panel.claimFailed', { claimed: claimedCount, failed: lines.length }) : t('panel.claimError', { message: lines[0].split(' — ').slice(1).join(' — ') }),
              lines: claimedCount > 0 ? lines : [],
            })
          } else {
            setResult({
              tone: 'ok',
              text:
                entries.length === 1
                  ? t('panel.claimed', { claimed: claimedCount, title: entries[0].dir })
                  : t('panel.claimAllDone', { claimed: claimedCount, groups: groupsDone }),
              lines: [],
            })
          }
          setSelected(new Set())
          setBusy(false)
          scan({ clearResult: false, soft: true })
        }

        /** Delete the given Sessions through the installed recycle-bin bundle. */
        const removeIds = async (ids) => {
          setConfirm(null)
          setBusy(true)
          setResult(null)
          const titles = {}
          for (const id of ids) {
            const title = titleOf(id)
            if (title !== undefined) titles[id] = title
          }
          try {
            const payload = await postJson('./api/local-cwd/remove', {
              sessionIds: ids,
              titles,
            })
            if (payload && payload.ok === true) {
              const removedList = Array.isArray(payload.removed) ? payload.removed : []
              const failedList = Array.isArray(payload.failed) ? payload.failed : []
              if (failedList.length > 0) {
                setResult({
                  tone: 'error',
                  text: t('panel.removeFailed', { removed: removedList.length, failed: failedList.length }),
                  lines: failedList.map((item) => `${titleOf(item.sessionId) || item.sessionId} — ${String(item.reason || '')}`),
                })
              } else {
                setResult({ tone: 'ok', text: t('panel.removed', { count: removedList.length }), lines: [] })
              }
              setSelected(new Set())
              scan({ clearResult: false, soft: true })
            } else {
              const detail =
                payload && payload.error ? String(payload.error.message || payload.error.code || '') : t('panel.errorUnknown')
              setResult({ tone: 'error', text: t('panel.removeError', { message: detail }), lines: [] })
            }
          } catch (error) {
            setResult({
              tone: 'error',
              text: t('panel.removeError', { message: String((error && error.message) || error) }),
              lines: [],
            })
          } finally {
            setBusy(false)
          }
        }

        const startSelected = () => {
          const entries = selectedEntries()
          if (entries.length === 0) return
          setConfirm({ kind: 'selected', count: entries.reduce((sum, e) => sum + e.sessionIds.length, 0), groups: entries.length })
        }

        const startAll = () => {
          const entries = allEntries()
          if (entries.length === 0) return
          setConfirm({ kind: 'all', count: claimableCount, groups: entries.length })
        }

        const startRemove = () => {
          const ids = selectedIds()
          if (ids.length === 0) return
          setConfirm({ kind: 'remove', count: ids.length })
        }

        const runConfirm = () => {
          if (!confirm) return
          if (confirm.kind === 'group') {
            const group = groups.find((candidate) => candidate.dir === confirm.dir)
            if (group) void claimEntries([{ dir: group.dir, sessionIds: group.sessions.map((s) => s.id) }])
            else setConfirm(null)
            return
          }
          if (confirm.kind === 'remove') {
            void removeIds(selectedIds())
            return
          }
          void claimEntries(confirm.kind === 'all' ? allEntries() : selectedEntries())
        }

        const total = state.kind === 'ready' ? (state.total ?? groups.reduce((sum, group) => sum + group.sessions.length, 0)) : 0
        const selectedCount = selected.size
        const skippedCount = total - claimableCount

        const toolbar =
          state.kind === 'ready' && total > 0
            ? h(
                'div',
                { className: 'cws-panel-toolbar' },
                h('div', { className: 'cws-check' },
                  h(CheckBox, {
                    checked: allSelectableSelected,
                    indeterminate: someSelected,
                    disabled: busy || selectableCount === 0,
                    label: t('panel.selectAll'),
                    onChange: () => {
                      // Only the master box clears everything; a row box never does.
                      if (allSelectableSelected) setSelected(new Set())
                      else selectAll()
                    },
                  }),
                  h('span', null, selectedCount > 0 ? t('panel.selected', { count: selectedCount }) : t('panel.selectAll')),
                ),
                h(
                  'button',
                  {
                    className: 'cws-btn',
                    'data-kind': 'ghost',
                    type: 'button',
                    disabled: busy || claimableCount === 0 || selectedCount >= claimableCount,
                    title: t('panel.selectAllClaimable'),
                    onClick: selectAllClaimable,
                  },
                  t('panel.selectAllClaimable'),
                ),
                selectedCount > 0
                  ? h(
                      'button',
                      { className: 'cws-btn', 'data-kind': 'ghost', type: 'button', disabled: busy, onClick: () => setSelected(new Set()) },
                      t('panel.clearSelection'),
                    )
                  : null,
                h(
                  'button',
                  {
                    className: 'cws-btn',
                    type: 'button',
                    disabled: busy || selectedCount === 0,
                    onClick: startSelected,
                  },
                  t('panel.claimSelected', { count: selectedCount }),
                ),
                h(
                  'button',
                  {
                    className: 'cws-btn',
                    type: 'button',
                    disabled: busy || claimableCount === 0,
                    onClick: startAll,
                  },
                  t('panel.claimAll'),
                ),
                h(
                  'button',
                  {
                    className: 'cws-btn',
                    'data-kind': 'danger',
                    type: 'button',
                    disabled: busy || selectedCount === 0,
                    onClick: startRemove,
                  },
                  t('panel.removeSelected', { count: selectedCount }),
                ),
                skippedCount > 0 ? h('div', { className: 'cws-label' }, t('panel.skipped', { count: skippedCount })) : null,
                total > 0 && claimableCount === 0
                  ? h('div', { className: 'cws-note', 'data-tone': 'error' }, t('panel.nothingClaimable'))
                  : null,
              )
            : null

        const confirmBar = confirm
          ? h(
              'div',
              { className: 'cws-panel-status' },
              h(
                'div',
                { className: 'cws-note', 'data-tone': 'error', role: 'alert' },
                confirm.kind === 'group'
                  ? t('panel.confirmTitle', { count: confirm.count })
                  : confirm.kind === 'remove'
                    ? t('panel.confirmRemoveTitle', { count: confirm.count })
                    : t('panel.confirmMore', { groups: confirm.groups, count: confirm.count }),
                '\n',
                confirm.kind === 'group'
                  ? confirm.dir
                  : confirm.kind === 'remove'
                    ? t('panel.confirmRemoveBody')
                    : t('panel.confirmSelected'),
              ),
              h(
                'div',
                { className: 'cws-toolbar-actions' },
                h(
                  'button',
                  { className: 'cws-btn', 'data-kind': 'ghost', type: 'button', disabled: busy, onClick: () => setConfirm(null) },
                  t('panel.confirmNo'),
                ),
                h(
                  'button',
                  {
                    className: 'cws-btn',
                    ...(confirm.kind === 'remove' ? { 'data-kind': 'danger' } : {}),
                    type: 'button',
                    disabled: busy,
                    onClick: runConfirm,
                  },
                  busy ? t('panel.claiming') : confirm.kind === 'remove' ? t('panel.confirmRemoveYes') : t('panel.confirmYes'),
                ),
              ),
            )
          : null

        return h(
          'div',
          { className: 'cws-panel' },
          h(
            'div',
            { className: 'cws-panel-inner' },
            h(
              'div',
              { className: 'cws-panel-head' },
              h('h1', null, t('panel.title')),
              h(
                'button',
                { className: 'cws-btn', type: 'button', disabled: busy || state.kind === 'loading', onClick: () => scan() },
                t('panel.refresh'),
              ),
            ),
            h('div', { className: 'cws-panel-intro' }, t('panel.intro')),
            h('div', { className: 'cws-panel-note' }, t('panel.note')),
            state.kind === 'loading' ? h('div', { className: 'cws-panel-empty', role: 'status' }, t('panel.loading')) : null,
            state.kind === 'error'
              ? h('div', { className: 'cws-panel-status' }, h('div', { className: 'cws-note', 'data-tone': 'error', role: 'alert' }, t('panel.error', { message: state.message })))
              : null,
            state.kind === 'ready' && total > 0
              ? h('div', { className: 'cws-panel-status' }, h('div', { className: 'cws-label' }, t('panel.count', { total })))
              : null,
            toolbar,
            confirmBar,
            result
              ? h(
                  'div',
                  { className: 'cws-panel-status' },
                  h(
                    'div',
                    { className: 'cws-note', 'data-tone': result.tone, role: 'status' },
                    result.text,
                    result.lines.length > 0 ? '\n' + result.lines.join('\n') : '',
                  ),
                  h(
                    'button',
                    { className: 'cws-btn', 'data-kind': 'ghost', type: 'button', style: { marginTop: 6 }, onClick: () => setResult(null) },
                    t('panel.dismiss'),
                  ),
                )
              : null,
            state.kind === 'ready' && groups.length === 0 ? h('div', { className: 'cws-panel-empty' }, t('panel.empty')) : null,
            state.kind === 'ready'
              ? groups.map((group) => {
                  const canClaim = claimableOf(group)
                  const ids = group.sessions.map((session) => session.id)
                  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id))
                  const someHere = !allSelected && ids.some((id) => selected.has(id))
                  return h(
                    'div',
                    { key: group.dir || '(none)', className: 'cws-group' },
                    h(
                      'div',
                      { className: 'cws-group-head' },
                      h('div', { className: 'cws-check' },
                        h(CheckBox, {
                          checked: allSelected,
                          indeterminate: someHere,
                          disabled: busy,
                          label: t('panel.selectGroup'),
                          title: t('panel.selectGroup'),
                          onChange: () => toggleGroup(group),
                        }),
                      ),
                      h('span', { className: 'cws-group-dir' }, group.dir === '' ? t('dialog.unset') : group.dir),
                      group.exists === true
                        ? h('div', { className: 'cws-group-badge' }, t('panel.newWorkspace'))
                        : group.dir === ''
                          ? h('div', { className: 'cws-group-badge', 'data-tone': 'error' }, '✕')
                          : h('div', { className: 'cws-group-badge', 'data-tone': 'error', title: t('panel.missing') }, '⚠'),
                    ),
                    group.workspace
                      ? h('div', { className: 'cws-panel-status' }, h('div', { className: 'cws-label' }, t('panel.ownedBy', { title: group.workspace.title })))
                      : null,
                    h(
                      'div',
                      { className: 'cws-group-sessions' },
                      group.sessions.map((session) =>
                        h(
                          'div',
                          {
                            key: session.id,
                            className: 'cws-session-row',
                            'data-selected': selected.has(session.id) ? 'true' : undefined,
                          },
                          h('div', { className: 'cws-check cws-session-check' },
                            h(CheckBox, {
                              checked: selected.has(session.id),
                              disabled: busy,
                              label: session.title || session.id,
                              onChange: () => toggleSession(session.id),
                            }),
                          ),
                          h(
                            'div',
                            { className: 'cws-session-main' },
                            h('div', { className: 'cws-session-title', title: session.title || session.id }, session.title || session.id),
                            h('div', { className: 'cws-session-id' }, session.id),
                          ),
                          h(
                            'button',
                            {
                              className: 'cws-btn',
                              'data-kind': 'ghost',
                              type: 'button',
                              onClick: () => open(session.id),
                            },
                            t('panel.open'),
                          ),
                        ),
                      ),
                    ),
                    group.dir === ''
                      ? h('div', { className: 'cws-panel-status' }, h('div', { className: 'cws-note', 'data-tone': 'error' }, t('panel.noRecord')))
                      : group.exists === false
                        ? h('div', { className: 'cws-panel-status' }, h('div', { className: 'cws-note', 'data-tone': 'error' }, t('panel.missing')))
                        : null,
                    h(
                      'div',
                      { className: 'cws-group-foot' },
                      h(
                        'button',
                        {
                          className: 'cws-btn',
                          type: 'button',
                          disabled: !canClaim || busy,
                          onClick: () => setConfirm({ kind: 'group', dir: group.dir, count: ids.length }),
                        },
                        busy
                          ? t('panel.claiming')
                          : t(ids.length === 1 ? 'panel.claimOne' : 'panel.claim', { count: ids.length }),
                      ),
                    ),
                  )
                })
              : null,
          ),
        )
      }

      // ==================================================================
      // Module
      // ==================================================================
      return {
        inject: ['slots', 'locale', 'uiWorkspace'],
        apply(ctx) {
          const t = ctx.locale.bind(NS)

          ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'cwd-switcher-dictionaries')
          ctx.effect(insertStyles, 'cwd-switcher-styles')

          // The dialog is answered by one host in `shell.overlay`, so it leaves the
          // header's clipping containers behind. `openDialog` records the trigger so
          // closing can return focus to it. `dialogOpen` lets a passive directory
          // check open the repair dialog automatically, once per Session.
          let openDialog = () => {}
          let dialogOpen = () => false
          const openState = { value: null }
          const autoChecked = new Set()

          function DirectoryDialog() {
            const [target, setTarget] = useState(null) // { sessionId, trigger } | null
            const [current, setCurrent] = useState(null) // string | null
            const [draft, setDraft] = useState('')
            const [busy, setBusy] = useState(false)
            const [failure, setFailure] = useState('')
            const [applied, setApplied] = useState('')
            const [missing, setMissing] = useState('')
            const [opening, setOpening] = useState(false)
            const [opened, setOpened] = useState('')
            const recents = useRecents()
            const inputRef = useRef(null)
            const modalRef = useRef(null)

            useEffect(() => {
              openDialog = (request) => {
                openState.value = request
                setTarget(request)
              }
              dialogOpen = () => openState.value !== null
              return () => {
                openDialog = () => {}
                dialogOpen = () => false
                openState.value = null
              }
            }, [])

            const close = useCallback(() => {
              openState.value = null
              setTarget((previous) => {
                if (previous && previous.trigger && typeof previous.trigger.focus === 'function') {
                  try {
                    previous.trigger.focus()
                  } catch {
                    /* the trigger unmounted; nothing to restore */
                  }
                }
                return null
              })
              setCurrent(null)
              setDraft('')
              setBusy(false)
              setFailure('')
              setApplied('')
              setMissing('')
              setOpening(false)
              setOpened('')
            }, [])

            // Read the current directory when the dialog opens; the request is
            // aborted when the dialog closes or the target changes.
            useEffect(() => {
              if (!target) return undefined
              const controller = new AbortController()
              const timeout = window.setTimeout(() => controller.abort(), 8000)
              setCurrent(null)
              setFailure('')
              setApplied('')
              setMissing('')
              setOpened('')
              setDraft('')
              const focusTimer = window.setTimeout(() => {
                if (inputRef.current) inputRef.current.focus()
              }, 0)
              postJson('./api/local-cwd/read', { sessionId: target.sessionId }, controller.signal)
                .then((result) => {
                  if (result && result.ok === true && typeof result.cwd === 'string') {
                    setCurrent(result.cwd)
                    setDraft(result.cwd)
                    // A recorded directory that no longer exists on disk: the dialog
                    // opens as a repair prompt with the reason spelled out.
                    if (result.exists === false) setMissing(t('dialog.missing', { path: result.cwd }))
                  } else {
                    setCurrent('')
                    setFailure(describeResult(result, t, 'error.read'))
                  }
                })
                .catch((error) => {
                  if (error && error.name === 'AbortError') {
                    setCurrent('')
                    setFailure(t('error.read'))
                    return
                  }
                  setCurrent('')
                  setFailure(t('error.read') + '\n' + t('error.detail', { message: String((error && error.message) || error) }))
                })
                .finally(() => window.clearTimeout(timeout))
              return () => {
                window.clearTimeout(timeout)
                window.clearTimeout(focusTimer)
                controller.abort()
              }
            }, [target])

            // Escape and a minimal Tab focus ring, ignored while a change is applying.
            useEffect(() => {
              if (!target) return undefined
              const onKey = (event) => {
                if (event.key === 'Escape') {
                  if (!busy) close()
                  return
                }
                if (event.key === 'Tab' && modalRef.current) {
                  const focusables = modalRef.current.querySelectorAll(
                    'button:not([disabled]), input:not([disabled])',
                  )
                  if (focusables.length === 0) return
                  const first = focusables[0]
                  const last = focusables[focusables.length - 1]
                  if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault()
                    last.focus()
                  } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault()
                    first.focus()
                  }
                }
              }
              document.addEventListener('keydown', onKey)
              return () => document.removeEventListener('keydown', onKey)
            }, [target, busy, close])

            if (!target) return null

            const applyPath = async (rawPath, options = {}) => {
              const clean = String(rawPath || '').trim()
              if (!clean) {
                setFailure(t('error.empty'))
                return
              }
              if (options.refuseSame && current !== null && current !== '' && clean === current) {
                setApplied(t('dialog.same'))
                setFailure('')
                return
              }
              setBusy(true)
              setFailure('')
              setApplied('')
              const controller = new AbortController()
              const timeout = window.setTimeout(() => controller.abort(), 30000)
              try {
                const result = await postJson('./api/local-cwd/apply', { sessionId: target.sessionId, path: clean }, controller.signal)
                if (result && result.ok === true && typeof result.cwd === 'string') {
                  // Stay open: refresh the current row, keep the success note visible.
                  setCurrent(result.cwd)
                  setDraft(result.cwd)
                  setMissing('')
                  setOpened('')
                  pushRecent(result.cwd)
                  setApplied(t('dialog.applied', { path: result.cwd }))
                  if (inputRef.current) inputRef.current.focus()
                  return
                }
                setFailure(describeResult(result, t, 'error.apply'))
                if (inputRef.current) inputRef.current.focus()
              } catch (error) {
                if (error && error.name === 'AbortError') {
                  setFailure(t('error.apply'))
                } else {
                  setFailure(`${t('error.apply')}\n${t('error.detail', { message: String((error && error.message) || error) })}`)
                }
                if (inputRef.current) inputRef.current.focus()
              } finally {
                window.clearTimeout(timeout)
                setBusy(false)
              }
            }

            const openFolder = async () => {
              if (!target) return
              setOpening(true)
              setFailure('')
              setOpened('')
              try {
                const payload = await postJson('./api/local-cwd/open', { sessionId: target.sessionId })
                if (payload && payload.ok === true) setOpened(t('dialog.opened', { path: payload.cwd }))
                else {
                  const detail = payload && payload.error ? String(payload.error.message || payload.error.code || '') : t('panel.errorUnknown')
                  setFailure(t('dialog.openFailed', { message: detail }))
                }
              } catch (error) {
                setFailure(t('dialog.openFailed', { message: String((error && error.message) || error) }))
              } finally {
                setOpening(false)
              }
            }

            const pick = async () => {
              setFailure('')
              try {
                const picked = await ctx.uiWorkspace.pickDirectory()
                if (typeof picked === 'string' && picked.length > 0) {
                  setDraft(picked)
                  if (inputRef.current) {
                    inputRef.current.focus()
                    inputRef.current.select()
                  }
                }
              } catch (error) {
                setFailure(t('error.pick') + '\n' + t('error.detail', { message: String((error && error.message) || error) }))
              }
            }

            const unchanged = current !== null && current !== '' && draft.trim() === current

            return h(
              'div',
              {
                className: 'cws-backdrop',
                onMouseDown: (event) => {
                  if (event.target === event.currentTarget && !busy) close()
                },
              },
              h(
                'div',
                {
                  ref: modalRef,
                  className: 'cws-modal',
                  role: 'dialog',
                  'aria-modal': 'true',
                  'aria-label': t('dialog.title'),
                },
                h('h2', null, t('dialog.title')),
                h('div', { className: 'cws-session' }, t('dialog.session', { id: target.sessionId.slice(0, 8) })),
                h('div', { className: 'cws-label' }, t('dialog.current')),
                h(
                  'div',
                  { className: 'cws-current-row' },
                  h(
                    'div',
                    { className: 'cws-current' },
                    current === null ? t('dialog.loading') : current || t('dialog.unset'),
                  ),
                  h(
                    'button',
                    {
                      className: 'cws-btn',
                      'data-kind': 'ghost',
                      type: 'button',
                      disabled: opening || current === null || current === '',
                      title: t('dialog.openNote'),
                      onClick: () => void openFolder(),
                    },
                    opening ? t('dialog.opening') : t('dialog.open'),
                  ),
                ),
                missing ? h('div', { className: 'cws-note', 'data-tone': 'error', role: 'alert' }, missing) : null,
                opened ? h('div', { className: 'cws-note', 'data-tone': 'ok', role: 'status' }, opened) : null,
                h('div', { className: 'cws-hint' }, t('dialog.scope')),
                h('div', { className: 'cws-label' }, t('dialog.path')),
                h(
                  'div',
                  { className: 'cws-row' },
                  h('input', {
                    ref: inputRef,
                    className: 'cws-input',
                    type: 'text',
                    value: draft,
                    placeholder: t('dialog.pathPlaceholder'),
                    disabled: busy,
                    spellCheck: false,
                    onChange: (event) => {
                      setDraft(event.target.value)
                      setApplied('')
                    },
                    onKeyDown: (event) => {
                      if (event.key === 'Enter') void applyPath(draft, { refuseSame: true })
                    },
                  }),
                  h(
                    'button',
                    { className: 'cws-btn', type: 'button', disabled: busy, onClick: () => void pick() },
                    t('dialog.pick'),
                  ),
                ),
                recents.length
                  ? h(
                      'div',
                      null,
                      h('div', { className: 'cws-label', style: { marginBottom: 4 } }, t('dialog.recents')),
                      h(
                        'div',
                        { className: 'cws-recents' },
                        recents
                          .filter((it) => it !== current)
                          .map((it) =>
                            h(
                              'button',
                              {
                                key: it,
                                className: 'cws-recent',
                                type: 'button',
                                disabled: busy,
                                title: it,
                                onClick: () => {
                                  setDraft(it)
                                  setApplied('')
                                  if (inputRef.current) {
                                    inputRef.current.focus()
                                    inputRef.current.select()
                                  }
                                },
                              },
                              it,
                            ),
                          ),
                      ),
                    )
                  : null,
                failure ? h('div', { className: 'cws-note', 'data-tone': 'error', role: 'status' }, failure) : null,
                applied ? h('div', { className: 'cws-note', 'data-tone': 'ok', role: 'status' }, applied) : null,
                h(
                  'div',
                  { className: 'cws-modal-foot' },
                  h(
                    'button',
                    { className: 'cws-btn', 'data-kind': 'ghost', type: 'button', disabled: busy, onClick: close },
                    t('dialog.cancel'),
                  ),
                  h(
                    'button',
                    {
                      className: 'cws-btn',
                      type: 'button',
                      disabled: busy || unchanged,
                      onClick: () => void applyPath(draft),
                    },
                    busy ? t('dialog.busy') : t('dialog.apply'),
                  ),
                ),
              ),
            )
          }

          ctx.effect(
            () =>
              ctx.slots.inject('shell.overlay', () =>
                ctx.slots.register({ name: 'shell.overlay', id: 'cwd-switcher.dialog', order: 910 }, DirectoryDialog),
              ),
            'cwd-switcher-dialog',
          )

          function HeaderAction({ sessionId }) {
            // Passive check once per Session per page: when the task's recorded
            // directory has gone (moved, renamed, deleted, or detached by a
            // workspace.json path edit), open the repair dialog by itself and
            // state the reason inside it.
            useEffect(() => {
              if (!sessionId || autoChecked.has(sessionId)) return undefined
              autoChecked.add(sessionId)
              const controller = new AbortController()
              const timeout = window.setTimeout(() => controller.abort(), 8000)
              postJson('./api/local-cwd/read', { sessionId }, controller.signal)
                .then((result) => {
                  if (result && result.ok === true && result.exists === false && !dialogOpen()) {
                    openDialog({ sessionId, trigger: null })
                  }
                })
                .catch(() => {
                  /* a failed passive check stays silent; the manual button still works */
                })
                .finally(() => window.clearTimeout(timeout))
              return () => {
                window.clearTimeout(timeout)
                controller.abort()
              }
            }, [sessionId])

            if (!sessionId) return null
            return h(
              'button',
              {
                className: 'cws-header-btn',
                type: 'button',
                title: t('action.title'),
                'aria-label': t('action.title'),
                onClick: (event) => {
                  event.stopPropagation()
                  openDialog({ sessionId, trigger: event.currentTarget })
                },
              },
              h(FolderGlyph, null),
            )
          }

          ctx.effect(
            () =>
              ctx.slots.inject('conversation.session.header.actions', () =>
                ctx.slots.register(
                  {
                    name: 'conversation.session.header.actions',
                    id: 'cwd-switcher',
                    order: 910,
                    label: () => t('action.title'),
                  },
                  HeaderAction,
                ),
              ),
            'cwd-switcher-header-action',
          )

          // The unassigned-tasks panel: one sidebar entry, one main view.
          ctx.effect(
            () =>
              ctx.slots.inject('main', () =>
                ctx.slots.register({ name: 'main', key: 'cwd-switcher-unassigned' }, () =>
                  h(UnassignedPanel, { t, open: (sessionId) => ctx.uiWorkspace.openSession(sessionId) }),
                ),
              ),
            'cwd-switcher-panel',
          )

          ctx.effect(
            () =>
              ctx.slots.inject('sidebar.panellist', () =>
                ctx.slots.register(
                  {
                    name: 'sidebar.panellist',
                    id: 'cwd-switcher-unassigned',
                    order: 720,
                    label: () => t('panel.title'),
                  },
                  () => h(UnassignedGlyph, { size: 16 }),
                ),
              ),
            'cwd-switcher-panel-entry',
          )
        },
      }
    })()


    // ==================================================================
    // Unit: Open-with and Send-to menu
    // Source: open-with-manager/client.js
    // ==================================================================
    const openWith = (() => {
      const React = require('react')
      const h = React.createElement
      const { useCallback, useEffect, useMemo, useRef, useState } = React

      const NS = 'open-with-manager'

      // ==================================================================
      // Dictionaries
      // ==================================================================
      const en = {
        'action.title': 'Add open-with entry',
        'action.tooltip': 'Add a program to this file type’s open-with list',
        'menu.more': 'More open-with options',
        'menu.moreShort': 'More',
        'menu.add': 'Choose another program…',
        'menu.sendTo': 'Send to',
        'menu.sendToEmpty': 'No Send-to targets',
        'menu.reveal': 'Show in folder',
        'menu.appsError': 'The association list could not be read',
        'menu.loading': 'Reading…',
        'menu.openWith': 'Open with {app}',
        'defaultTag': 'default',
        'dialog.title': 'Add an open-with entry',
        'dialog.subtitle':
          'Registers a program for one file type, so it appears in the open-with list of every file that shares the extension. Only this user account changes; the system default stays as it is.',
        'dialog.extension': 'File type',
        'dialog.extensionHint': 'Applies to every {extension} file.',
        'dialog.extensionMissing': 'Open this dialog from a file, so its type is known.',
        'dialog.search': 'Find a program',
        'dialog.searchPlaceholder': 'Filter installed programs, or paste a full .exe path',
        'dialog.noMatch': 'No installed program matches that text.',
        'dialog.manage': 'Entries this plugin added',
        'dialog.manageEmpty': 'None of this type yet.',
        'dialog.remove': 'Remove',
        'dialog.add': 'Add',
        'dialog.adding': 'Adding…',
        'dialog.removing': 'Removing…',
        'dialog.close': 'Close',
        'dialog.refresh': 'Refresh',
        'dialog.current': 'Currently offered for {extension}',
        'dialog.currentEmpty': 'The system reports no program for this type yet.',
        'dialog.loadingPrograms': 'Reading installed programs…',
        'dialog.firstRun': 'This can take a few seconds the first time.',
        'dialog.note': 'Adding never changes the system default application.',
        'error.add': 'The entry could not be added.',
        'error.remove': 'The entry could not be removed.',
        'error.candidates': 'Installed programs could not be listed.',
        'error.resolve': 'This card’s file could not be resolved on the Host.',
        'error.unavailable': 'This is not a Windows desktop, or the Host cannot reach the Windows Shell.',
        'error.detail': 'Detail: {message}',
        'toast.added': '“{name}” now appears in the open-with list for {extension} files.',
        'toast.removed': '“{name}” was removed from the open-with list for {extension} files.',
        'toast.opened': 'Opened in {app}.',
        'toast.sent': 'Sent to “{target}”.',
        'toast.revealed': 'Shown in the file manager.',
        'toast.failed': 'That action failed.',
      }
      const zh = {
        'action.title': '添加打开方式',
        'action.tooltip': '给这类文件的打开方式列表增加一个程序',
        'menu.more': '更多打开方式',
        'menu.moreShort': '更多',
        'menu.add': '选择其他程序…',
        'menu.sendTo': '发送到',
        'menu.sendToEmpty': '没有可用的发送到目标',
        'menu.reveal': '显示文件位置',
        'menu.appsError': '无法读取程序关联列表',
        'menu.loading': '读取中…',
        'menu.openWith': '用 {app} 打开',
        'defaultTag': '默认',
        'dialog.title': '添加打开方式',
        'dialog.subtitle':
          '为一个文件类型登记程序。登记后，该类型的所有文件都会在打开方式列表里看到它。只修改当前用户账户，不会改动系统默认程序。',
        'dialog.extension': '文件类型',
        'dialog.extensionHint': '对所有 {extension} 文件生效。',
        'dialog.extensionMissing': '请从文件打开这个对话框，这样才能确定文件类型。',
        'dialog.search': '查找程序',
        'dialog.searchPlaceholder': '筛选已安装程序，或粘贴 .exe 的完整路径',
        'dialog.noMatch': '没有匹配的已安装程序。',
        'dialog.manage': '本插件添加的条目',
        'dialog.manageEmpty': '这个类型还没有。',
        'dialog.remove': '移除',
        'dialog.add': '添加',
        'dialog.adding': '正在添加…',
        'dialog.removing': '正在移除…',
        'dialog.close': '关闭',
        'dialog.refresh': '刷新',
        'dialog.current': '当前 {extension} 可用的程序',
        'dialog.currentEmpty': '系统目前没有报告这个类型的可用程序。',
        'dialog.loadingPrograms': '正在读取已安装程序…',
        'dialog.firstRun': '第一次打开可能需要几秒钟。',
        'dialog.note': '添加不会修改系统的默认打开程序。',
        'error.add': '添加条目失败。',
        'error.remove': '移除条目失败。',
        'error.candidates': '无法列出已安装程序。',
        'error.resolve': '无法在 Host 上解析这张卡片的文件。',
        'error.unavailable': '这不是 Windows 桌面，或 Host 无法访问 Windows Shell。',
        'error.detail': '详情：{message}',
        'toast.added': '「{name}」已加入 {extension} 文件的打开方式列表。',
        'toast.removed': '已从 {extension} 文件的打开方式列表移除「{name}」。',
        'toast.opened': '已用 {app} 打开。',
        'toast.sent': '已发送到「{target}」。',
        'toast.revealed': '已在文件管理器中显示。',
        'toast.failed': '操作失败。',
      }

      // ==================================================================
      // Helpers
      // ==================================================================
      async function postJson(path, payload, signal) {
        const response = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload ?? {}),
          signal,
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      }

      /**
       * Post a diagnostic line to the Host, which logs it. The browser half cannot
       * be inspected from outside the page, so this is how a render problem
       * becomes visible during verification.
       */
      function reportDebug(message) {
        void fetch('./api/open-with/debug', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message }),
        }).catch(() => { /* diagnostics never disturb the UI */ })
      }

      function describeFailure(result, t, fallbackKey) {
        const message = result && result.error ? String(result.error.message ?? '') : ''
        const base = t(fallbackKey)
        return message === '' ? base : `${base}\n${t('error.detail', { message })}`
      }

      function fileNameOf(path) {
        if (typeof path !== 'string') return ''
        return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
      }

      function extensionOf(path) {
        const name = fileNameOf(path)
        const dot = name.lastIndexOf('.')
        return dot > 0 && dot < name.length - 1 ? name.slice(dot).toLowerCase() : null
      }

      function displayNameOf(executable) {
        return fileNameOf(String(executable ?? '')).replace(/\.exe$/i, '')
      }

      // ==================================================================
      // Styles
      // ==================================================================
      const CSS = `
  /* ---- split control, sized for the document header's 24px row ---- */
  .owm-anchor{display:inline-flex;flex:none;align-self:center;position:relative;}
  .owm-bare{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;height:24px;
    width:24px;padding:0;border:1px solid transparent;border-radius:6px;background:none;cursor:pointer;
    color:var(--dsw-alias-label-secondary);font-family:inherit;}
  .owm-bare:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}
  .owm-bare:focus-visible{background:var(--dsw-alias-bg-layer-2);}
  .owm-bare:disabled{opacity:.5;cursor:default;}
  .owm-split{display:inline-flex;align-items:stretch;box-sizing:border-box;height:24px;overflow:hidden;
    border:0.5px solid var(--dsw-alias-border-l1);border-radius:6px;font-family:inherit;}
  .owm-main,.owm-chevron{display:inline-flex;align-items:center;justify-content:center;border:0;background:none;
    color:var(--dsw-alias-label-primary);font-size:11px;line-height:16px;white-space:nowrap;cursor:pointer;
    font-family:inherit;}
  .owm-main{gap:4px;padding:3px 5px;}
  .owm-chevron{padding:3px 4px 3px 3px;border-left:0.5px solid var(--dsw-alias-border-l1);
    color:var(--dsw-alias-label-secondary);}
  .owm-main:hover:not(:disabled),.owm-chevron:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);}
  .owm-main:focus-visible,.owm-chevron:focus-visible{background:var(--dsw-alias-bg-layer-2);}
  .owm-main:disabled,.owm-chevron:disabled{cursor:default;opacity:.6;}
  .owm-appicon{object-fit:contain;flex:none;}

  /* ---- popup menu ---- */
  .owm-menu{position:fixed;z-index:1400;min-width:200px;max-width:320px;max-height:min(420px,60vh);overflow-y:auto;
    padding:4px;border-radius:10px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);
    border:1px solid var(--dsw-alias-border-l2);box-shadow:0 10px 32px rgba(0,0,0,.24);font-size:12px;}
  .owm-item{display:flex;align-items:center;gap:7px;width:100%;box-sizing:border-box;padding:5px 8px;border:none;
    border-radius:6px;background:none;color:inherit;font-size:12px;font-family:inherit;text-align:left;cursor:pointer;}
  .owm-item:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);}
  .owm-item:disabled{cursor:default;color:var(--dsw-alias-label-secondary);}
  .owm-item-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .owm-item-tag{flex:none;font-size:10px;color:var(--dsw-alias-label-secondary);}
  .owm-sep{height:1px;margin:4px 6px;background:var(--dsw-alias-border-l1);}
  .owm-menu-empty{padding:6px 8px;font-size:11.5px;color:var(--dsw-alias-label-secondary);}
  .owm-sub{position:relative;}
  .owm-submenu{position:absolute;left:calc(100% - 4px);top:0;min-width:170px;max-height:260px;overflow-y:auto;
    padding:4px;border-radius:10px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);
    border:1px solid var(--dsw-alias-border-l2);box-shadow:0 10px 32px rgba(0,0,0,.24);z-index:1401;}

  /* ---- dialog ---- */
  .owm-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;z-index:1500;}
  .owm-dialog{width:min(660px,calc(100vw - 32px));max-height:min(760px,calc(100vh - 64px));display:flex;flex-direction:column;
    background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);
    border-radius:14px;box-shadow:0 18px 48px rgba(0,0,0,.28);overflow:hidden;}
  .owm-head{padding:18px 20px 12px;display:flex;align-items:flex-start;gap:12px;}
  .owm-head-text{flex:1;min-width:0;}
  .owm-title{margin:0;font-size:15px;font-weight:600;line-height:1.4;}
  .owm-sub-text{margin:6px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary);}
  .owm-close{flex:none;width:26px;height:26px;border:none;border-radius:7px;background:transparent;cursor:pointer;
    color:var(--dsw-alias-label-secondary);font-size:16px;line-height:1;display:flex;align-items:center;justify-content:center;}
  .owm-close:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}
  .owm-body{padding:0 20px 8px;overflow-y:auto;display:flex;flex-direction:column;gap:14px;}
  .owm-field{display:flex;flex-direction:column;gap:6px;}
  .owm-label{font-size:12px;font-weight:600;}
  .owm-hint{font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary);}
  .owm-input{width:100%;box-sizing:border-box;padding:7px 10px;border-radius:8px;font-size:12px;font-family:inherit;
    background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);outline:none;}
  .owm-input:focus{border-color:var(--dsw-alias-brand-primary);}
  .owm-input:disabled{opacity:.6;}
  .owm-list{border:1px solid var(--dsw-alias-border-l1);border-radius:9px;max-height:200px;overflow-y:auto;
    background:var(--dsw-alias-bg-base);}
  .owm-row{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:6px 10px;border:none;
    background:transparent;text-align:left;font-size:12px;color:var(--dsw-alias-label-primary);font-family:inherit;
    border-bottom:1px solid var(--dsw-alias-border-l1);}
  .owm-row:last-child{border-bottom:none;}
  .owm-row[data-interactive="true"]{cursor:pointer;}
  .owm-row[data-interactive="true"]:hover{background:var(--dsw-alias-bg-layer-2);}
  .owm-row[data-selected="true"]{background:var(--dsw-alias-bg-layer-2);}
  .owm-row-main{flex:1;min-width:0;}
  .owm-row-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .owm-row-path{font-size:10.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .owm-tag{flex:none;font-size:10px;padding:1px 6px;border-radius:5px;background:var(--dsw-alias-bg-layer-2);
    color:var(--dsw-alias-label-secondary);}
  .owm-empty{padding:14px 12px;font-size:12px;color:var(--dsw-alias-label-secondary);text-align:center;}
  .owm-section-title{font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:space-between;gap:8px;}
  .owm-error{margin:0 20px 8px;padding:8px 10px;border-radius:8px;font-size:11.5px;line-height:1.55;white-space:pre-wrap;
    color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-layer-2);
    border:1px solid var(--dsw-alias-state-error-primary);}
  .owm-foot{display:flex;align-items:center;gap:8px;padding:12px 20px 16px;border-top:1px solid var(--dsw-alias-border-l1);}
  .owm-spacer{flex:1;}
  .owm-btn{padding:6px 14px;border-radius:8px;font-size:12px;cursor:pointer;font-family:inherit;
    border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);}
  .owm-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);}
  .owm-btn:disabled{opacity:.55;cursor:default;}
  .owm-btn-primary{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:#fff;}
  .owm-btn-primary:hover:not(:disabled){filter:brightness(1.06);background:var(--dsw-alias-brand-primary);}
  .owm-btn-quiet{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary);padding:4px 10px;}
  .owm-btn-quiet:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}
  `

      function insertStyles() {
        const style = document.createElement('style')
        style.setAttribute('data-open-with-manager', '')
        style.textContent = CSS
        document.head.appendChild(style)
        return () => { style.remove() }
      }

      // ==================================================================
      // Glyphs
      // ==================================================================
      function ChevronDown({ size = 10 }) {
        return h(
          'svg',
          { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
          h('path', { d: 'M4 6.2 8 10.2 12 6.2', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        )
      }

      function ChevronRight({ size = 10 }) {
        return h(
          'svg',
          { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
          h('path', { d: 'M6.2 4 10.2 8 6.2 12', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        )
      }

      function FolderGlyph({ size = 13 }) {
        return h(
          'svg',
          { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
          h('path', {
            d: 'M1.8 4.4c0-.7.5-1.2 1.2-1.2h2.6l1.4 1.6h5.2c.7 0 1.2.5 1.2 1.2v6.4c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2z',
            stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round',
          }),
        )
      }

      function PlusGlyph({ size = 13 }) {
        return h(
          'svg',
          { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
          h('path', { d: 'M12.3 8.2v4.2M10.2 10.3h4.2', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
          h('rect', { x: 1.6, y: 2.9, width: 8.4, height: 10.2, rx: 1.5, stroke: 'currentColor', strokeWidth: 1.3 }),
          h('path', { d: 'M1.6 5.9h8.4', stroke: 'currentColor', strokeWidth: 1.3 }),
        )
      }

      function SendGlyph({ size = 13 }) {
        return h(
          'svg',
          { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
          h('path', {
            d: 'M2 8 14 3l-4.2 10.2-2-4.2z',
            stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round',
          }),
        )
      }

      // ==================================================================
      // Module
      // ==================================================================
      return {
        inject: ['slots', 'locale', 'contextMenus'],
        apply(ctx) {
          const t = ctx.locale.bind(NS)

          ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'open-with-manager dictionaries')
          ctx.effect(insertStyles, 'open-with-manager styles')

          const openDialogRef = { current: () => {} }
          const notify = (text, success) => ctx.contextMenus.notify(text, success)

          // --------------------------------------------------------------
          // Send-to targets: one observable snapshot the menu can observe, so a
          // menu opened before the read lands still grows its submenu afterwards.
          // --------------------------------------------------------------
          const sendToState = { targets: [], listeners: new Set() }
          const sendToTargets = {
            getSnapshot: () => sendToState.targets,
            subscribe: (listener) => {
              sendToState.listeners.add(listener)
              return () => { sendToState.listeners.delete(listener) }
            },
          }
          let sendToInFlight = null
          const refreshSendTo = () => {
            if (sendToInFlight !== null) return sendToInFlight
            sendToInFlight = postJson('./api/open-with/sendto/list', {})
              .then((result) => {
                const next = result.ok === true && Array.isArray(result.targets) ? result.targets : []
                sendToState.targets = next
                for (const listener of [...sendToState.listeners]) {
                  try { listener() } catch { /* a broken listener must not stop the others */ }
                }
              })
              .catch(() => { /* an unreadable folder simply offers no targets */ })
              .finally(() => { sendToInFlight = null })
            return sendToInFlight
          }

          // --------------------------------------------------------------
          // Dialog host
          // --------------------------------------------------------------
          function AddEntryDialog() {
            const [target, setTarget] = useState(null)
            const [candidates, setCandidates] = useState(null)
            const [loadingCandidates, setLoadingCandidates] = useState(false)
            const [text, setText] = useState('')
            const [selected, setSelected] = useState('')
            const [entries, setEntries] = useState([])
            const [busy, setBusy] = useState('')
            const [failure, setFailure] = useState('')
            const [notice, setNotice] = useState('')
            const [current, setCurrent] = useState(null)
            const dialogRef = useRef(null)
            const searchRef = useRef(null)

            useEffect(() => {
              openDialogRef.current = (next) => {
                setTarget(next)
                setText('')
                setSelected('')
                setFailure('')
                setNotice('')
                setCurrent(null)
              }
              return () => { openDialogRef.current = () => {} }
            }, [])

            const extension = target?.extension ?? null

            const close = useCallback(() => {
              setTarget(null)
              setBusy('')
              setFailure('')
              setNotice('')
            }, [])

            useEffect(() => {
              if (target === null) return undefined
              let live = true
              const controller = new AbortController()
              if (candidates === null) {
                setLoadingCandidates(true)
                postJson('./api/open-with/candidates', {}, controller.signal)
                  .then((result) => {
                    if (!live) return
                    if (result.ok === true) setCandidates(result.candidates ?? [])
                    else { setCandidates([]); setFailure(describeFailure(result, t, 'error.candidates')) }
                  })
                  .catch((error) => {
                    if (live && error.name !== 'AbortError') { setCandidates([]); setFailure(t('error.unavailable')) }
                  })
                  .finally(() => { if (live) setLoadingCandidates(false) })
              }
              postJson('./api/open-with/list', {}, controller.signal)
                .then((result) => { if (live && result.ok === true) setEntries(result.entries ?? []) })
                .catch(() => { /* advisory only */ })
              return () => { live = false; controller.abort() }
            }, [target])

            useEffect(() => {
              if (extension === null) { setCurrent(null); return undefined }
              let live = true
              const controller = new AbortController()
              setCurrent(null)
              postJson('./api/open-with/query', { path: `C:\\__open-with-manager__\\sample${extension}` }, controller.signal)
                .then((result) => { if (live && result.ok === true) setCurrent(result.applications ?? []) })
                .catch(() => { /* hide the summary */ })
              return () => { live = false; controller.abort() }
            }, [extension, notice])

            useEffect(() => {
              if (target === null) return undefined
              const onKey = (event) => {
                if (event.key === 'Escape') { event.stopPropagation(); close(); return }
                if (event.key !== 'Tab') return
                const root = dialogRef.current
                if (root === null) return
                const focusable = root.querySelectorAll('button:not(:disabled),input:not(:disabled),[tabindex]:not([tabindex="-1"])')
                if (focusable.length === 0) return
                const first = focusable[0]
                const last = focusable[focusable.length - 1]
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
              }
              document.addEventListener('keydown', onKey, true)
              const timer = window.setTimeout(() => { searchRef.current?.focus() }, 30)
              return () => {
                document.removeEventListener('keydown', onKey, true)
                window.clearTimeout(timer)
              }
            }, [target])

            const pastedPath = useMemo(() => {
              const value = text.trim().replace(/^"+|"+$/g, '')
              return /^[a-zA-Z]:[\\/].*\.exe$/i.test(value) ? value : null
            }, [text])

            const filtered = useMemo(() => {
              const all = candidates ?? []
              const needle = text.trim().toLowerCase()
              if (needle === '') return all.slice(0, 150)
              return all
                .filter((item) => item.name.toLowerCase().includes(needle) || item.path.toLowerCase().includes(needle))
                .slice(0, 200)
            }, [candidates, text])

            const chosen = selected !== '' ? selected : (pastedPath ?? '')
            const managed = useMemo(
              () => entries.filter((entry) => extension === null || entry.extension === extension),
              [entries, extension],
            )

            const refreshEntries = async () => {
              try {
                const listed = await postJson('./api/open-with/list', {})
                if (listed.ok === true) setEntries(listed.entries ?? [])
              } catch { /* the next open retries */ }
            }

            const submit = async () => {
              if (extension === null || chosen === '') return
              setBusy('add')
              setFailure('')
              try {
                const result = await postJson('./api/open-with/add', { extension, executable: chosen })
                if (result.ok !== true) { setFailure(describeFailure(result, t, 'error.add')); return }
                const message = t('toast.added', { name: displayNameOf(chosen), extension })
                setNotice(message)
                notify(message, true)
                setSelected('')
                setText('')
                await refreshEntries()
              } catch {
                setFailure(t('error.unavailable'))
              } finally {
                setBusy('')
              }
            }

            const remove = async (entry) => {
              setBusy(`remove:${entry.executable}`)
              setFailure('')
              try {
                const result = await postJson('./api/open-with/remove', {
                  extension: entry.extension, executable: entry.executable,
                })
                if (result.ok !== true) { setFailure(describeFailure(result, t, 'error.remove')); return }
                const message = t('toast.removed', { name: displayNameOf(entry.executable), extension: entry.extension })
                setNotice(message)
                await refreshEntries()
              } catch {
                setFailure(t('error.unavailable'))
              } finally {
                setBusy('')
              }
            }

            if (target === null) return null

            const canAdd = extension !== null && chosen !== '' && busy === ''

            const programList = loadingCandidates && candidates === null
              ? h('div', { className: 'owm-empty' }, `${t('dialog.loadingPrograms')} ${t('dialog.firstRun')}`)
              : pastedPath !== null
                ? h('div', {
                  className: 'owm-row',
                  'data-interactive': 'true',
                  'data-selected': String(selected === pastedPath),
                  tabIndex: 0,
                  onClick: () => { setSelected(pastedPath) },
                  onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(pastedPath) } },
                },
                h('span', { className: 'owm-row-main' },
                  h('div', { className: 'owm-row-name' }, fileNameOf(pastedPath)),
                  h('div', { className: 'owm-row-path' }, pastedPath)))
                : filtered.length === 0
                  ? h('div', { className: 'owm-empty' }, t('dialog.noMatch'))
                  : filtered.map((item) => h('div', {
                    key: item.path,
                    className: 'owm-row',
                    'data-interactive': 'true',
                    'data-selected': String(selected === item.path),
                    tabIndex: 0,
                    onClick: () => { setSelected(item.path) },
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(item.path) }
                    },
                  },
                  h('span', { className: 'owm-row-main' },
                    h('div', { className: 'owm-row-name' }, item.name),
                    h('div', { className: 'owm-row-path' }, item.path))))

            return h(
              'div',
              {
                className: 'owm-backdrop',
                onMouseDown: (event) => { if (event.target === event.currentTarget) close() },
              },
              h(
                'div',
                { ref: dialogRef, className: 'owm-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('dialog.title') },
                h(
                  'div',
                  { className: 'owm-head' },
                  h('div', { className: 'owm-head-text' },
                    h('h2', { className: 'owm-title' }, t('dialog.title')),
                    h('p', { className: 'owm-sub-text' }, t('dialog.subtitle'))),
                  h('button', { type: 'button', className: 'owm-close', 'aria-label': t('dialog.close'), onClick: close }, '×'),
                ),
                failure === '' ? null : h('div', { className: 'owm-error' }, failure),
                h(
                  'div',
                  { className: 'owm-body' },
                  h('div', { className: 'owm-field' },
                    h('div', { className: 'owm-label' }, t('dialog.extension')),
                    h('input', {
                      className: 'owm-input', type: 'text', value: extension ?? '', readOnly: true,
                      disabled: extension === null, 'aria-label': t('dialog.extension'),
                    }),
                    h('div', { className: 'owm-hint' },
                      extension === null ? t('dialog.extensionMissing') : t('dialog.extensionHint', { extension }))),
                  h('div', { className: 'owm-field' },
                    h('div', { className: 'owm-label' }, t('dialog.search')),
                    h('input', {
                      ref: searchRef, className: 'owm-input', type: 'text', value: text,
                      placeholder: t('dialog.searchPlaceholder'), 'aria-label': t('dialog.search'),
                      disabled: extension === null,
                      onChange: (event) => { setText(event.target.value); setSelected('') },
                    }),
                    h('div', { className: 'owm-list' }, programList)),
                  h('div', { className: 'owm-field' },
                    h('div', { className: 'owm-label' }, t('dialog.current', { extension: extension ?? '' })),
                    current === null
                      ? h('div', { className: 'owm-hint' }, '…')
                      : current.length === 0
                        ? h('div', { className: 'owm-hint' }, t('dialog.currentEmpty'))
                        : h('div', { className: 'owm-list' }, current.slice(0, 40).map((app) => h(
                          'div',
                          { key: app.id, className: 'owm-row' },
                          h('span', { className: 'owm-row-main' }, h('div', { className: 'owm-row-name' }, app.name || fileNameOf(app.id))),
                          app.default ? h('span', { className: 'owm-tag' }, t('defaultTag')) : null,
                        )))),
                  h('div', { className: 'owm-field' },
                    h('div', { className: 'owm-section-title' },
                      h('span', null, t('dialog.manage')),
                      h('button', {
                        type: 'button', className: 'owm-btn owm-btn-quiet', disabled: busy !== '',
                        onClick: () => void refreshEntries(),
                      }, t('dialog.refresh'))),
                    managed.length === 0
                      ? h('div', { className: 'owm-hint' }, t('dialog.manageEmpty'))
                      : h('div', { className: 'owm-list' }, managed.map((entry) => h(
                        'div',
                        { key: `${entry.extension}:${entry.executable}`, className: 'owm-row' },
                        h('span', { className: 'owm-row-main' },
                          h('div', { className: 'owm-row-name' }, displayNameOf(entry.executable)),
                          h('div', { className: 'owm-row-path' }, String(entry.executable ?? ''))),
                        h('button', {
                          type: 'button', className: 'owm-btn owm-btn-quiet', disabled: busy !== '',
                          onClick: () => void remove(entry),
                        }, busy === `remove:${entry.executable}` ? t('dialog.removing') : t('dialog.remove')),
                      )))),
                  h('div', { className: 'owm-hint' }, t('dialog.note')),
                ),
                h(
                  'div',
                  { className: 'owm-foot' },
                  notice === '' ? null : h('span', { className: 'owm-hint' }, notice),
                  h('div', { className: 'owm-spacer' }),
                  h('button', { type: 'button', className: 'owm-btn', onClick: close }, t('dialog.close')),
                  h('button', {
                    type: 'button', className: 'owm-btn owm-btn-primary', disabled: !canAdd,
                    onClick: () => void submit(),
                  }, busy === 'add' ? t('dialog.adding') : t('dialog.add')),
                ),
              ),
            )
          }

          ctx.effect(
            () => ctx.slots.inject('shell.overlay', () => ctx.slots.register(
              { name: 'shell.overlay', id: 'open-with-manager.dialog', order: 915 },
              AddEntryDialog,
            )),
            'open-with-manager dialog',
          )

          // --------------------------------------------------------------
          // File context menu: both additions live here, so nothing is added
          // beside or inside the shipped open-with control.
          //
          // The Send-to targets are read once through a tiny snapshot store, and
          // the menu observes that store so a menu opened before the read landed
          // still grows its submenu when the answer arrives.
          // --------------------------------------------------------------
          ctx.effect(() => ctx.contextMenus.register({
            id: 'open-with-manager.file',
            target: 'file',
            order: 140,
            observe: () => [sendToTargets],
            resolve: ({ path }) => {
              const extension = extensionOf(path)
              // Keep the submenu current: a program added or removed in Explorer
              // shows up the next time this menu opens.
              void refreshSendTo()
              const actions = [{
                id: 'addOpenWith',
                label: t('menu.add'),
                icon: { key: 'open-with-manager.add' },
                disabled: extension === null,
                failureLabel: t('error.add'),
                run: () => { openDialogRef.current({ extension, trigger: null }) },
              }]
              const targets = sendToTargets.getSnapshot()
              if (targets.length > 0) {
                actions.push({
                  id: 'sendTo',
                  label: t('menu.sendTo'),
                  icon: { key: 'open-with-manager.sendto' },
                  children: targets.map((target) => ({
                    id: `sendto:${target.id}`,
                    label: target.name,
                    icon: { key: 'open-with-manager.sendto' },
                    failureLabel: t('toast.failed'),
                    run: async () => {
                      const result = await postJson('./api/open-with/sendto/send', { path, target: target.id })
                      notify(result.ok === true ? t('toast.sent', { target: target.name }) : t('toast.failed'), result.ok === true)
                    },
                  })),
                })
              }
              return actions
            },
          }), 'open-with-manager file context menu')

          // Read the Send-to folder once, and refresh it after each menu use.
          void refreshSendTo()

          for (const [key, Glyph] of [
            ['open-with-manager.add', PlusGlyph],
            ['open-with-manager.sendto', SendGlyph],
          ]) {
            ctx.effect(
              () => ctx.slots.inject('contextMenu.icon', () => ctx.slots.register(
                { name: 'contextMenu.icon', key },
                () => h(Glyph),
              )),
              `open-with-manager context icon ${key}`,
            )
          }
        },
      }
    })()


    // ==================================================================
    // Unit: Session recycle bin
    // Source: session-recycle-bin/client.js
    // ==================================================================
    const recycleBin = (() => {
      'use strict'
      const React = require('react')
      const h = React.createElement
      const { useState, useEffect, useMemo, useRef } = React

      // ==================================================================
      // Locale
      // ==================================================================
      const NS = 'sessionRecycleBin'
      const en = {
        'panel.title': 'Recycle bin',
        'panel.subtitle': 'Deleted conversations are moved here. They leave the list, and their history is kept until you empty the bin.',
        'panel.empty.title': 'The recycle bin is empty',
        'panel.empty.hint': 'Use the delete button on a conversation row to move it here.',
        'panel.count': '{count} item(s)',
        'panel.restoreAll': 'Restore all',
        'panel.clear': 'Empty recycle bin',
        'panel.restore': 'Restore',
        'panel.open': 'Open',
        'panel.forget': 'Delete for good',
        'panel.failed': 'Failed: {reason}',
        'panel.deletedAt': 'Deleted {time}',
        'panel.untitled': 'Untitled conversation',
        'action.delete': 'Delete conversation',
        'confirm.deleteTitle': 'Delete this conversation?',
        'confirm.deleteBody': '“{title}” is removed from the conversation list and moved to the recycle bin. Its history is kept until you empty the bin, and you can restore it from there.',
        'confirm.delete': 'Delete',
        'confirm.cancel': 'Cancel',
        'confirm.clearTitle': 'Empty the recycle bin?',
        'confirm.clearBody': 'These {count} item(s) are deleted for good. Their conversation history is destroyed and cannot be recovered.',
        'confirm.clearAction': 'Empty recycle bin',
        'confirm.forgetTitle': 'Delete for good?',
        'confirm.forgetBody': '“{title}” and its entire history are deleted for good. This cannot be undone.',
        'confirm.forgetAction': 'Delete for good',
        'notice.cleared': 'The recycle bin is now empty.',
        'notice.restoredAll': 'Everything in the recycle bin was restored.',
      }
      const zh = {
        'panel.title': '回收站',
        'panel.subtitle': '被删除的对话会移到这里：它们离开列表，历史会一直保留到你清空回收站为止。',
        'panel.empty.title': '回收站是空的',
        'panel.empty.hint': '点击对话行上的删除按钮，就能把对话移到这里。',
        'panel.count': '共 {count} 项',
        'panel.restoreAll': '全部恢复',
        'panel.clear': '清空回收站',
        'panel.restore': '恢复',
        'panel.open': '打开',
        'panel.forget': '彻底删除',
        'panel.failed': '操作失败：{reason}',
        'panel.deletedAt': '删除于 {time}',
        'panel.untitled': '未命名对话',
        'action.delete': '删除对话',
        'confirm.deleteTitle': '删除这个对话？',
        'confirm.deleteBody': '“{title}”将从对话列表中移除并移入回收站。对话历史会保留到你清空回收站为止，你也可以随时从回收站恢复。',
        'confirm.delete': '删除',
        'confirm.cancel': '取消',
        'confirm.clearTitle': '清空回收站？',
        'confirm.clearBody': '这 {count} 项将被彻底删除，对话历史也会一并销毁，无法恢复。',
        'confirm.clearAction': '清空回收站',
        'confirm.forgetTitle': '彻底删除？',
        'confirm.forgetBody': '“{title}”及其全部历史将被彻底删除，此操作不可撤销。',
        'confirm.forgetAction': '彻底删除',
        'notice.cleared': '回收站已清空。',
        'notice.restoredAll': '回收站中的对话已全部恢复。',
      }

      // ==================================================================
      // Styles — theme tokens only
      // ==================================================================
      const CSS = `
  .srb-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:28px;
    padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);
    background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);
    font-size:13px;line-height:1;cursor:pointer;font-family:inherit}
  .srb-btn:hover{background:var(--dsw-alias-bg-layer-2)}
  .srb-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
  .srb-btn[data-kind=ghost]{border-color:transparent;background:transparent}
  .srb-btn[data-kind=ghost]:hover{background:var(--dsw-alias-bg-layer-2)}
  .srb-btn[data-kind=danger]{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
  .srb-btn[disabled]{opacity:.45;cursor:default}
  .srb-icon-btn{width:24px;height:24px;padding:0;border-radius:6px;border:none;background:transparent;
    color:var(--dsw-alias-label-secondary);cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
  .srb-icon-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
  .srb-icon-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
  .srb-menu-row{display:flex;width:100%;align-items:center;gap:8px;padding:6px 10px;border:none;
    background:transparent;color:var(--dsw-alias-label-primary);font-size:13px;font-family:inherit;
    text-align:start;cursor:pointer;border-radius:6px}
  .srb-menu-row:hover,.srb-menu-row:focus-visible{background:var(--dsw-alias-bg-layer-2);outline:none}
  .srb-menu-sep{height:1px;margin:4px 0;background:var(--dsw-alias-border-l1)}
  .srb-panel{display:flex;flex-direction:column;height:100%;min-height:0;overflow:auto;
    background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:24px 16px}
  .srb-inner{width:100%;max-width:720px;margin:0 auto;display:flex;flex-direction:column;gap:14px}
  .srb-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap}
  .srb-title{font-size:18px;font-weight:600}
  .srb-sub{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:4px}
  .srb-actions{display:flex;gap:8px;flex-wrap:wrap}
  .srb-list{display:flex;flex-direction:column;gap:8px;list-style:none;margin:0;padding:0}
  .srb-row{display:flex;align-items:center;gap:12px;padding:12px;border-radius:10px;
    border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
  .srb-row-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
  .srb-row-title{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .srb-row-meta{font-size:12px;color:var(--dsw-alias-label-secondary);display:flex;gap:8px;flex-wrap:wrap}
  .srb-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px}
  .srb-note{font-size:12px;color:var(--dsw-alias-label-secondary);border-radius:8px;padding:8px 10px;
    background:var(--dsw-alias-bg-layer-2);white-space:pre-line;overflow-wrap:anywhere}
  .srb-note[data-tone=error]{color:var(--dsw-alias-state-error-primary);border:1px solid var(--dsw-alias-state-error-primary)}
  .srb-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:48px 16px;
    border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;
    color:var(--dsw-alias-label-secondary);text-align:center}
  .srb-empty strong{color:var(--dsw-alias-label-primary);font-size:14px;font-weight:600}
  .srb-backdrop{position:fixed;inset:0;z-index:2147482000;display:flex;align-items:center;
    justify-content:center;padding:16px;background:rgba(0,0,0,.35)}
  .srb-modal{width:min(420px,100%);border-radius:12px;padding:18px;display:flex;flex-direction:column;
    gap:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-overlay);
    color:var(--dsw-alias-label-primary);box-shadow:0 16px 48px rgba(0,0,0,.28)}
  .srb-modal h2{margin:0;font-size:15px;font-weight:600}
  .srb-modal p{margin:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
  .srb-modal-foot{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
  `

      // One document-level style element, owned by the plugin's effect so a reload
      // or an unload replaces or removes it instead of stacking duplicates.
      const STYLE_ID = 'srb-styles'
      function insertStyles() {
        const previous = document.getElementById(STYLE_ID)
        if (previous) previous.remove()
        const el = document.createElement('style')
        el.id = STYLE_ID
        el.textContent = CSS
        document.head.appendChild(el)
        return () => {
          if (el.parentNode) el.parentNode.removeChild(el)
        }
      }

      // ==================================================================
      // The Host routes owned by this bundle's Host half
      // ==================================================================
      const DELETE_PATH = './api/local-recycle/delete'
      const LIST_PATH = './api/local-recycle/list'
      const RESTORE_PATH = './api/local-recycle/restore'
      const FORGET_PATH = './api/local-recycle/forget'
      const CLEAR_PATH = './api/local-recycle/clear'

      /** Call one Host route and return its JSON body. */
      async function postJson(path, payload, signal) {
        const response = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload ?? {}),
          signal,
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      }

      /** The failure message of one Host answer, or a generic fallback. */
      function failureOf(result, fallback) {
        if (result && result.ok === false && result.error) {
          return String(result.error.message || result.error.code || fallback)
        }
        return fallback
      }

      function formatTime(millis) {
        try {
          return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
            new Date(millis),
          )
        } catch (error) {
          return new Date(millis).toISOString()
        }
      }

      // ==================================================================
      // Shared glyph
      // ==================================================================
      function TrashGlyph({ size = 14 }) {
        return h(
          'svg',
          {
            viewBox: '0 0 16 16',
            width: size,
            height: size,
            'aria-hidden': true,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            style: { display: 'block' },
          },
          h('path', { d: 'M2.6 4.2h10.8' }),
          h('path', { d: 'M6.2 4.2V2.6h3.6v1.6' }),
          h('path', { d: 'M4 4.2l.7 9.2h6.6l.7-9.2' }),
          h('path', { d: 'M6.7 6.6v4.4M9.3 6.6v4.4' }),
        )
      }

      // ==================================================================
      // Module
      // ==================================================================
      return {
        inject: ['slots', 'locale', 'uiWorkspace'],
        apply(ctx) {
          const t = ctx.locale.bind(NS)

          ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'recycle-bin-dictionaries')
          ctx.effect(insertStyles, 'recycle-bin-styles')

          // ---- the Host operations --------------------------------------
          /** Read the recycle bin's current contents. */
          async function listEntries() {
            const result = await postJson(LIST_PATH, {})
            if (result && result.ok === true && Array.isArray(result.entries)) return result.entries
            throw new Error(failureOf(result, t('panel.failed', { reason: 'unknown error' })))
          }

          // Every dialog — the delete confirmation, the empty-bin confirmation,
          // and the delete-for-good confirmation — is answered by one host in
          // `shell.overlay`, so a request from a sidebar row or a panel row
          // leaves the columns' scroll and transform containers behind.
          let askDialog = () => Promise.resolve(false)
          const ask = (request) => askDialog(request)

          function DialogHost() {
            const [pending, setPending] = useState(null)
            const ref = useRef(null)

            useEffect(() => {
              askDialog = (request) => new Promise((resolve) => setPending({ ...request, resolve }))
              return () => {
                askDialog = () => Promise.resolve(false)
              }
            }, [])

            useEffect(() => {
              if (!pending) return undefined
              const onKey = (event) => {
                if (event.key === 'Escape') {
                  const { resolve } = pending
                  setPending(null)
                  resolve(false)
                }
              }
              document.addEventListener('keydown', onKey)
              if (ref.current) ref.current.focus()
              return () => document.removeEventListener('keydown', onKey)
            }, [pending])

            if (!pending) return null
            const settle = (value) => {
              const { resolve } = pending
              setPending(null)
              resolve(value)
            }
            return h(
              'div',
              {
                className: 'srb-backdrop',
                onMouseDown: (event) => {
                  if (event.target === event.currentTarget) settle(false)
                },
              },
              h(
                'div',
                { className: 'srb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': pending.title },
                h('h2', null, pending.title),
                h('p', null, pending.body),
                h(
                  'div',
                  { className: 'srb-modal-foot' },
                  h(
                    'button',
                    {
                      className: 'srb-btn',
                      'data-kind': 'ghost',
                      type: 'button',
                      onClick: () => settle(false),
                    },
                    t('confirm.cancel'),
                  ),
                  h(
                    'button',
                    {
                      ref,
                      className: 'srb-btn',
                      'data-kind': pending.kind || 'primary',
                      type: 'button',
                      onClick: () => settle(true),
                    },
                    pending.confirmLabel,
                  ),
                ),
              ),
            )
          }

          ctx.effect(
            () =>
              ctx.slots.inject('shell.overlay', () =>
                ctx.slots.register(
                  { name: 'shell.overlay', id: 'session-recycle-bin.dialog-host', order: 900 },
                  DialogHost,
                ),
              ),
            'recycle-bin-dialog-host',
          )

          // ---- delete button on each conversation row -------------------
          function RowDeleteAction({ sessionId, displayTitle }) {
            const [failure, setFailure] = useState('')
            if (!sessionId) return null
            const label = t('action.delete')
            const title = (displayTitle || '').trim() || t('panel.untitled')
            return h(
              React.Fragment,
              null,
              h(
                'button',
                {
                  className: 'srb-icon-btn',
                  type: 'button',
                  title: label,
                  'aria-label': label,
                  onClick: async (event) => {
                    event.stopPropagation()
                    setFailure('')
                    const approved = await ask({
                      title: t('confirm.deleteTitle'),
                      body: t('confirm.deleteBody', { title }),
                      confirmLabel: t('confirm.delete'),
                      kind: 'danger',
                    })
                    if (!approved) return
                    try {
                      const result = await postJson(DELETE_PATH, { sessionId, title })
                      if (!result || result.ok !== true) {
                        setFailure(failureOf(result, t('panel.failed', { reason: 'unknown error' })))
                      }
                    } catch (error) {
                      setFailure(error instanceof Error ? error.message : String(error))
                    }
                  },
                },
                h(TrashGlyph, null),
              ),
              failure
                ? h(
                    'div',
                    { className: 'srb-note', 'data-tone': 'error', role: 'status' },
                    t('panel.failed', { reason: failure }),
                  )
                : null,
            )
          }

          ctx.effect(
            () =>
              ctx.slots.inject('sidebar.workspaces.session.row.action', () =>
                ctx.slots.register(
                  {
                    name: 'sidebar.workspaces.session.row.action',
                    id: 'session-recycle-bin.delete',
                    order: 900,
                    label: () => t('action.delete'),
                  },
                  RowDeleteAction,
                ),
              ),
            'recycle-bin-row-action',
          )

          // ---- row inside the conversation "..." menu -------------------
          function MenuDeleteRow({ sessionId, displayTitle, useMenuOpenState }) {
            const openState = useMenuOpenState ? useMenuOpenState() : [false, () => {}]
            const setMenuOpen = openState[1]
            if (!sessionId) return null
            const title = (displayTitle || '').trim() || t('panel.untitled')
            return h(
              React.Fragment,
              null,
              h('div', { className: 'srb-menu-sep', role: 'separator' }),
              h(
                'button',
                {
                  className: 'srb-menu-row',
                  type: 'button',
                  role: 'menuitem',
                  onClick: async (event) => {
                    event.stopPropagation()
                    setMenuOpen(false)
                    const approved = await ask({
                      title: t('confirm.deleteTitle'),
                      body: t('confirm.deleteBody', { title }),
                      confirmLabel: t('confirm.delete'),
                      kind: 'danger',
                    })
                    if (!approved) return
                    try {
                      const result = await postJson(DELETE_PATH, { sessionId, title })
                      if (!result || result.ok !== true) {
                        console.log('delete failed:', failureOf(result, 'unknown error'))
                      }
                    } catch (error) {
                      console.log('delete failed:', error instanceof Error ? error.message : error)
                    }
                  },
                },
                h(TrashGlyph, null),
                h('span', null, t('action.delete')),
              ),
            )
          }

          ctx.effect(
            () =>
              ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
                ctx.slots.register(
                  {
                    name: 'sidebar.workspaces.session.menu.item',
                    id: 'session-recycle-bin.menu-delete',
                    order: 900,
                    label: () => t('action.delete'),
                  },
                  MenuDeleteRow,
                ),
              ),
            'recycle-bin-menu-row',
          )

          // ---- the recycle bin panel ------------------------------------
          function BinRow({ entry, onChanged }) {
            const [busy, setBusy] = useState(false)
            const [failure, setFailure] = useState('')
            const title = entry.title || t('panel.untitled')
            const act = async (fn) => {
              setBusy(true)
              setFailure('')
              try {
                await fn()
                onChanged()
              } catch (error) {
                setFailure(error instanceof Error ? error.message : String(error))
              } finally {
                setBusy(false)
              }
            }
            return h(
              'li',
              { className: 'srb-row' },
              h(
                'div',
                { className: 'srb-row-main' },
                h('span', { className: 'srb-row-title', title }, title),
                h(
                  'div',
                  { className: 'srb-row-meta' },
                  h('span', null, t('panel.deletedAt', { time: formatTime(entry.deletedAt) })),
                  h('span', { className: 'srb-mono', title: entry.sessionId }, entry.sessionId),
                ),
                failure
                  ? h(
                      'div',
                      { className: 'srb-note', 'data-tone': 'error', role: 'status' },
                      t('panel.failed', { reason: failure }),
                    )
                  : null,
              ),
              h(
                'div',
                { className: 'srb-actions' },
                h(
                  'button',
                  {
                    className: 'srb-btn',
                    type: 'button',
                    disabled: busy,
                    onClick: () => act(() => postJson(RESTORE_PATH, { sessionId: entry.sessionId })),
                  },
                  t('panel.restore'),
                ),
                h(
                  'button',
                  {
                    className: 'srb-btn',
                    'data-kind': 'ghost',
                    type: 'button',
                    disabled: busy,
                    onClick: () =>
                      act(async () => {
                        const result = await postJson(RESTORE_PATH, { sessionId: entry.sessionId })
                        if (!result || result.ok !== true) {
                          throw new Error(failureOf(result, 'restore failed'))
                        }
                        ctx.uiWorkspace.openSession(entry.sessionId)
                      }),
                  },
                  t('panel.open'),
                ),
                h(
                  'button',
                  {
                    className: 'srb-btn',
                    'data-kind': 'danger',
                    type: 'button',
                    disabled: busy,
                    onClick: async () => {
                      const approved = await ask({
                        title: t('confirm.forgetTitle'),
                        body: t('confirm.forgetBody', { title }),
                        confirmLabel: t('confirm.forgetAction'),
                        kind: 'danger',
                      })
                      if (!approved) return
                      await act(() => postJson(FORGET_PATH, { sessionId: entry.sessionId }))
                    },
                  },
                  t('panel.forget'),
                ),
              ),
            )
          }

          function RecycleBinPanel() {
            const [entries, setEntries] = useState([])
            const [notice, setNotice] = useState('')
            const [loading, setLoading] = useState(true)

            const refresh = async () => {
              try {
                setEntries(await listEntries())
              } catch (error) {
                setNotice(t('panel.failed', { reason: error instanceof Error ? error.message : String(error) }))
              } finally {
                setLoading(false)
              }
            }

            useEffect(() => {
              refresh()
            }, [])

            const restoreAll = async () => {
              setNotice('')
              const failures = []
              for (const entry of entries) {
                try {
                  const result = await postJson(RESTORE_PATH, { sessionId: entry.sessionId })
                  if (!result || result.ok !== true) {
                    failures.push(`${entry.sessionId}: ${failureOf(result, 'restore failed')}`)
                  }
                } catch (error) {
                  failures.push(`${entry.sessionId}: ${error instanceof Error ? error.message : error}`)
                }
              }
              setNotice(failures.length ? failures.join('\n') : t('notice.restoredAll'))
              await refresh()
            }

            const clearBin = async () => {
              const approved = await ask({
                title: t('confirm.clearTitle'),
                body: t('confirm.clearBody', { count: entries.length }),
                confirmLabel: t('confirm.clearAction'),
                kind: 'danger',
              })
              if (!approved) return
              try {
                const result = await postJson(CLEAR_PATH, {})
                if (!result || result.ok !== true) {
                  setNotice(t('panel.failed', { reason: failureOf(result, 'unknown error') }))
                } else {
                  setNotice(t('notice.cleared'))
                }
              } catch (error) {
                setNotice(t('panel.failed', { reason: error instanceof Error ? error.message : String(error) }))
              }
              await refresh()
            }

            return h(
              'div',
              { className: 'srb-panel' },
              h(
                'div',
                { className: 'srb-inner' },
                h(
                  'div',
                  { className: 'srb-head' },
                  h(
                    'div',
                    null,
                    h('div', { className: 'srb-title' }, t('panel.title')),
                    h(
                      'div',
                      { className: 'srb-sub' },
                      entries.length
                        ? `${t('panel.subtitle')} ${t('panel.count', { count: entries.length })}`
                        : t('panel.subtitle'),
                    ),
                  ),
                  entries.length
                    ? h(
                        'div',
                        { className: 'srb-actions' },
                        h(
                          'button',
                          {
                            className: 'srb-btn',
                            'data-kind': 'ghost',
                            type: 'button',
                            onClick: restoreAll,
                          },
                          t('panel.restoreAll'),
                        ),
                        h(
                          'button',
                          {
                            className: 'srb-btn',
                            'data-kind': 'danger',
                            type: 'button',
                            onClick: clearBin,
                          },
                          t('panel.clear'),
                        ),
                      )
                    : null,
                ),
                notice ? h('div', { className: 'srb-note', role: 'status' }, notice) : null,
                loading
                  ? null
                  : entries.length
                    ? h(
                        'ul',
                        { className: 'srb-list' },
                        entries.map((entry) =>
                          h(BinRow, { key: entry.sessionId, entry, onChanged: refresh }),
                        ),
                      )
                    : h(
                        'div',
                        { className: 'srb-empty' },
                        h(TrashGlyph, { size: 28 }),
                        h('strong', null, t('panel.empty.title')),
                        h('span', null, t('panel.empty.hint')),
                      ),
              ),
            )
          }

          ctx.effect(
            () =>
              ctx.slots.inject('main', () =>
                ctx.slots.register({ name: 'main', key: 'session-recycle-bin' }, RecycleBinPanel),
              ),
            'recycle-bin-main-panel',
          )

          ctx.effect(
            () =>
              ctx.slots.inject('sidebar.panellist', () =>
                ctx.slots.register(
                  {
                    name: 'sidebar.panellist',
                    id: 'session-recycle-bin',
                    order: 700,
                    label: () => t('panel.title'),
                  },
                  () => h(TrashGlyph, { size: 16 }),
                ),
              ),
            'recycle-bin-sidebar-entry',
          )
        },
      }
    })()


    // ==================================================================
    // Unit: Task estimate
    // Source: task-estimate/client.js
    // ==================================================================
    const taskEstimate = (() => {
      'use strict'

      const React = require('react')
      const reactDom = require('react-dom')
      const h = React.createElement
      const { useState, useEffect, useRef, useCallback } = React

      const NS = 'task-estimate'

      // ==================================================================
      // Locale
      // ==================================================================
      const zh = {
        'duration.seconds': '{seconds} 秒',
        'duration.minutes': '{minutes} 分 {seconds} 秒',
        'duration.hours': '{hours} 小时 {minutes} 分',
        'strip.aria': '当前任务：已用 {time}，消耗 {tokens} tokens',
        'strip.ariaEstimate': '当前任务：已用 {time}，消耗 {tokens} tokens；预估约 {estTime}、{estTokens} tokens',
        'panel.title': '当前任务消耗',
        'panel.status.running': '进行中',
        'panel.status.done': '已结束',
        'panel.turn': '第 {turn} 轮',
        'panel.elapsed': '已用时间',
        'panel.estimate': '预估消耗',
        'panel.estimateValue': '约 {time} · 约 {tokens} tokens',
        'panel.basis': '本会话每轮平均（{count} 轮）',
        'panel.basisNone': '还没有可参考的已完成轮次',
        'panel.tokens': '本任务 Token 合计',
        'panel.input': '输入（未命中缓存）',
        'panel.cacheRead': '缓存读取',
        'panel.cacheWrite': '缓存写入',
        'panel.output': '输出',
        'panel.steps': '步骤数',
        'panel.session': '会话累计',
        'panel.sessionValue': '{tokens} tokens · {time}',
        'panel.close': '关闭',
      }

      const en = {
        'duration.seconds': '{seconds}s',
        'duration.minutes': '{minutes}m{seconds}s',
        'duration.hours': '{hours}h{minutes}m',
        'strip.aria': 'Current task: {time} elapsed, {tokens} tokens',
        'strip.ariaEstimate': 'Current task: {time} elapsed, {tokens} tokens; estimated about {estTime} and {estTokens} tokens',
        'panel.title': 'Current task usage',
        'panel.status.running': 'Running',
        'panel.status.done': 'Finished',
        'panel.turn': 'Turn {turn}',
        'panel.elapsed': 'Elapsed',
        'panel.estimate': 'Estimated consumption',
        'panel.estimateValue': 'about {time} · about {tokens} tokens',
        'panel.basis': 'This session’s per-turn average ({count} turns)',
        'panel.basisNone': 'No finished turn to measure against yet',
        'panel.tokens': 'Task tokens total',
        'panel.input': 'Input (uncached)',
        'panel.cacheRead': 'Cache read',
        'panel.cacheWrite': 'Cache write',
        'panel.output': 'Output',
        'panel.steps': 'Steps',
        'panel.session': 'Session total',
        'panel.sessionValue': '{tokens} tokens · {time}',
        'panel.close': 'Close',
      }

      // ==================================================================
      // Styles — host theme tokens only, so light/dark follow the palette.
      // ==================================================================
      const CSS = `
  .tse-anchor{display:inline-flex;min-width:0;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);
    line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px))}
  .tse-pill{box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;max-width:100%;
    padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm,6px);background:transparent;
    color:var(--dsw-alias-label-secondary);font:inherit;font-variant-numeric:tabular-nums;
    line-height:inherit;white-space:nowrap;cursor:pointer}
  .tse-pill:hover{color:var(--dsw-alias-label-primary)}
  .tse-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
  .tse-pill[aria-expanded=true]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
  .tse-pill svg{flex:none;width:14px;height:14px}
  .tse-reading{overflow:hidden;text-overflow:ellipsis}
  .tse-sep{color:var(--dsw-alias-label-secondary);opacity:.6;margin:0 5px}
  .tse-estimate{color:var(--dsw-alias-label-secondary);opacity:.75}
  .tse-panel{position:fixed;z-index:2147483000;box-sizing:border-box;width:min(310px,calc(100vw - 24px));
    padding:12px 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,10px);
    background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);
    box-shadow:0 12px 32px rgba(0,0,0,.24);font-size:13px;line-height:1.5}
  .tse-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
  .tse-headline{font-size:13px;font-weight:600}
  .tse-status{color:var(--dsw-alias-label-secondary);font-size:12px;white-space:nowrap}
  .tse-rule{height:1px;margin:10px 0;background:var(--dsw-alias-border-l1)}
  .tse-rows{display:grid;grid-template-columns:auto auto;justify-content:space-between;gap:6px 14px;margin:0}
  .tse-rows dt{color:var(--dsw-alias-label-secondary);font-size:12px;min-width:0}
  .tse-rows dd{margin:0;text-align:end;font-variant-numeric:tabular-nums;font-size:12px}
  .tse-estimate-row{display:flex;flex-direction:column;gap:2px}
  .tse-estimate-label{color:var(--dsw-alias-label-secondary);font-size:12px}
  .tse-estimate-value{font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}
  .tse-basis{color:var(--dsw-alias-label-secondary);font-size:11px;opacity:.85}
  .tse-close{position:absolute;top:8px;right:8px;width:24px;height:24px;padding:0;border:none;
    border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;
    font:inherit;line-height:1}
  .tse-close:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
  .tse-close:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
  `
      const STYLE_ID = 'tse-styles'
      function insertStyles() {
        const previous = document.getElementById(STYLE_ID)
        if (previous !== null) previous.remove()
        const el = document.createElement('style')
        el.id = STYLE_ID
        el.textContent = CSS
        document.head.appendChild(el)
        return () => {
          if (el.parentNode !== null) el.parentNode.removeChild(el)
        }
      }

      // ==================================================================
      // Folding the durable event window
      //
      // The Client already follows the Session's committed events
      // (`binding.eventSource`); folding that window is the shipped
      // window-scoped read used when no per-Turn projection exists. Only
      // whole-value events are read, so a transient assistant delta never
      // changes the reading.
      // ==================================================================
      const zeroBuckets = () => ({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })

      /** The newest usage sample one durable Assistant event reports. */
      function usageOf(event) {
        const data = event.data
        if (event.type === 'assistant/message' && data.usage !== undefined) return data.usage
        if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return undefined
        const stream = data.stream
        if (!Array.isArray(stream)) return undefined
        for (let index = stream.length - 1; index >= 0; index -= 1) {
          const record = stream[index]
          if (record !== null && typeof record === 'object' && record.type === 'chunk') {
            const chunk = record.chunk
            if (chunk !== null && typeof chunk === 'object' && chunk.type === 'usage') return chunk.usage
          }
        }
        return undefined
      }

      const bucketsFrom = (usage) => ({
        inputTokens: usage.inputTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
        cacheReadTokens: usage.cacheReadTokens ?? 0,
        cacheWriteTokens: usage.cacheWriteTokens ?? 0,
      })

      /**
       * Fold the loaded event window into the current Turn's reading.
       *
       * The scan starts at the window's LAST `turn/start`, because everything
       * before it is overwritten by that boundary — so the work scales with the
       * open Turn, not with the whole page. This matters: the window publishes on
       * every streamed assistant delta, and this selector runs on each publish.
       *
       * A retried step reports usage more than once for the same `(turn, step)`,
       * so the newest sample replaces the previous one instead of adding to it,
       * and `llm/retry-started` closes that replacement slot.
       *
       * @param window - the Session event window snapshot.
       * @returns the reading, or null before the window holds a `turn/start`.
       */
      function foldCurrentTask(window) {
        const entries = window === undefined || window === null ? undefined : window.entries
        if (!Array.isArray(entries) || entries.length === 0) return null
        let start = -1
        for (let index = entries.length - 1; index >= 0; index -= 1) {
          const entry = entries[index]
          if (entry === null || typeof entry !== 'object' || entry.type !== 'event') continue
          const event = entry.event
          if (event !== null && typeof event === 'object' && event.type === 'turn/start') {
            start = index
            break
          }
        }
        if (start === -1) return null
        let current = null
        for (let index = start; index < entries.length; index += 1) {
          const entry = entries[index]
          if (entry === null || typeof entry !== 'object' || entry.type !== 'event') continue
          const event = entry.event
          if (event === null || typeof event !== 'object') continue
          const data = event.data
          switch (event.type) {
            case 'turn/start': {
              current = {
                turn: data.turn,
                startedAt: event.time,
                endedAt: null,
                steps: 0,
                ...zeroBuckets(),
                lastSample: null,
              }
              break
            }
            case 'turn/end': {
              if (current !== null && data.turn === current.turn && current.endedAt === null) {
                current.endedAt = event.time
              }
              break
            }
            case 'step/start': {
              if (current !== null && data.turn === current.turn) current.steps += 1
              break
            }
            case 'llm/retry-started': {
              const last = current === null ? null : current.lastSample
              if (last !== null && last !== undefined && last.turn === data.turn && last.step === data.step) {
                current.lastSample = null
              }
              break
            }
            case 'assistant/message':
            case 'assistant/attempt': {
              if (current === null || data.turn !== current.turn) break
              const usage = usageOf(event)
              if (usage === undefined) break
              const buckets = bucketsFrom(usage)
              const last = current.lastSample
              const previous =
                last !== null && last !== undefined && last.turn === data.turn && last.step === data.step
                  ? last.buckets
                  : undefined
              current.inputTokens = current.inputTokens - (previous?.inputTokens ?? 0) + buckets.inputTokens
              current.outputTokens = current.outputTokens - (previous?.outputTokens ?? 0) + buckets.outputTokens
              current.cacheReadTokens =
                current.cacheReadTokens - (previous?.cacheReadTokens ?? 0) + buckets.cacheReadTokens
              current.cacheWriteTokens =
                current.cacheWriteTokens - (previous?.cacheWriteTokens ?? 0) + buckets.cacheWriteTokens
              current.lastSample = { turn: data.turn, step: data.step, buckets }
              break
            }
            default:
              break
          }
        }
        if (current === null) return null
        return current
      }

      /** Compare two fold results so a streamed token delta does not re-render the strip. */
      function sameReading(left, right) {
        if (left === right) return true
        if (left === null || right === null) return false
        return (
          left.turn === right.turn &&
          left.startedAt === right.startedAt &&
          left.endedAt === right.endedAt &&
          left.steps === right.steps &&
          left.inputTokens === right.inputTokens &&
          left.outputTokens === right.outputTokens &&
          left.cacheReadTokens === right.cacheReadTokens &&
          left.cacheWriteTokens === right.cacheWriteTokens
        )
      }

      // ==================================================================
      // Formatting
      // ==================================================================
      /** One decimal below a minute, m/s below an hour, h/m above. */
      function formatDuration(ms, t) {
        const seconds = Math.max(0, ms) / 1000
        if (seconds < 60) return t('duration.seconds', { seconds: Math.round(seconds * 10) / 10 })
        const whole = Math.round(seconds)
        if (whole < 3600) {
          return t('duration.minutes', { minutes: Math.floor(whole / 60), seconds: whole % 60 })
        }
        return t('duration.hours', {
          hours: Math.floor(whole / 3600),
          minutes: Math.floor((whole % 3600) / 60),
        })
      }

      /** Exact below 1000, then K/M with one decimal. */
      function formatTokens(value, t) {
        if (!Number.isFinite(value)) return '0'
        const rounded = Math.max(0, Math.round(value))
        if (rounded < 1000) return String(rounded)
        const scaled = (n) => String(Math.round(n * 10) / 10)
        if (rounded < 1e6) return t('number.thousand', { value: scaled(rounded / 1e3) })
        return t('number.million', { value: scaled(rounded / 1e6) })
      }

      const totalOf = (reading) =>
        reading.inputTokens + reading.outputTokens + reading.cacheReadTokens + reading.cacheWriteTokens

      // ==================================================================
      // Glyphs — drawn locally; a plugin imports no harness Client package.
      // ==================================================================
      function ClockGlyph() {
        return h(
          'svg',
          {
            viewBox: '0 0 16 16',
            'aria-hidden': true,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            style: { display: 'block' },
          },
          h('circle', { cx: 8, cy: 8, r: 6.1 }),
          h('path', { d: 'M8 4.4V8l2.4 1.6' }),
        )
      }

      function TokenGlyph() {
        return h(
          'svg',
          {
            viewBox: '0 0 16 16',
            'aria-hidden': true,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            style: { display: 'block' },
          },
          h('ellipse', { cx: 8, cy: 4.3, rx: 5.1, ry: 2.2 }),
          h('path', { d: 'M2.9 4.3v7.4c0 1.2 2.3 2.2 5.1 2.2s5.1-1 5.1-2.2V4.3' }),
          h('path', { d: 'M2.9 8c0 1.2 2.3 2.2 5.1 2.2s5.1-1 5.1-2.2' }),
        )
      }

      // ==================================================================
      // Panel — portaled to document.body: the docked composer is a
      // containing block for fixed-position descendants.
      // ==================================================================
      function Panel({ anchorRef, view, elapsedMs, estimate, session, t, onClose }) {
        const panelRef = useRef(null)
        const [position, setPosition] = useState(null)

        useEffect(() => {
          const anchor = anchorRef.current
          if (anchor === null) return undefined
          const place = () => {
            const rect = anchor.getBoundingClientRect()
            const panel = panelRef.current
            const width = panel === null ? 310 : panel.offsetWidth
            const height = panel === null ? 240 : panel.offsetHeight
            const margin = 12
            const gap = 8
            let left = rect.left + rect.width / 2 - width / 2
            left = Math.max(margin, Math.min(left, window.innerWidth - width - margin))
            let top = rect.top - height - gap
            if (top < margin) top = rect.bottom + gap
            top = Math.max(margin, Math.min(top, window.innerHeight - height - margin))
            setPosition({ left, top })
          }
          place()
          window.addEventListener('resize', place)
          window.addEventListener('scroll', place, true)
          return () => {
            window.removeEventListener('resize', place)
            window.removeEventListener('scroll', place, true)
          }
        }, [anchorRef])

        useEffect(() => {
          const onKeyDown = (event) => {
            if (event.key === 'Escape') onClose()
          }
          const onPointerDown = (event) => {
            const panel = panelRef.current
            const anchor = anchorRef.current
            if (panel !== null && panel.contains(event.target)) return
            if (anchor !== null && anchor.contains(event.target)) return
            onClose()
          }
          document.addEventListener('keydown', onKeyDown)
          document.addEventListener('pointerdown', onPointerDown, true)
          return () => {
            document.removeEventListener('keydown', onKeyDown)
            document.removeEventListener('pointerdown', onPointerDown, true)
          }
        }, [anchorRef, onClose])

        const rows = [
          [t('panel.elapsed'), formatDuration(elapsedMs, t)],
          [t('panel.tokens'), formatTokens(totalOf(view), t)],
          [t('panel.input'), formatTokens(view.inputTokens, t)],
          [t('panel.cacheRead'), formatTokens(view.cacheReadTokens, t)],
          [t('panel.cacheWrite'), formatTokens(view.cacheWriteTokens, t)],
          [t('panel.output'), formatTokens(view.outputTokens, t)],
          [t('panel.steps'), String(view.steps)],
        ]
        if (session !== null) {
          rows.push([t('panel.session'), t('panel.sessionValue', session)])
        }

        return reactDom.createPortal(
          h(
            'div',
            {
              ref: panelRef,
              className: 'tse-panel',
              role: 'dialog',
              'aria-label': t('panel.title'),
              style:
                position === null
                  ? { visibility: 'hidden', left: 0, top: 0 }
                  : { left: position.left, top: position.top },
            },
            h(
              'div',
              { className: 'tse-head' },
              h('span', { className: 'tse-headline' }, t('panel.title')),
              h(
                'span',
                { className: 'tse-status' },
                `${view.endedAt === null ? t('panel.status.running') : t('panel.status.done')} · ${t(
                  'panel.turn',
                  { turn: view.turn },
                )}`,
              ),
            ),
            h('div', { className: 'tse-rule', 'aria-hidden': true }),
            h(
              'div',
              { className: 'tse-estimate-row' },
              h('span', { className: 'tse-estimate-label' }, t('panel.estimate')),
              h(
                'span',
                { className: 'tse-estimate-value' },
                estimate === null
                  ? '—'
                  : t('panel.estimateValue', {
                      time: formatDuration(estimate.ms, t),
                      tokens: formatTokens(estimate.tokens, t),
                    }),
              ),
              h(
                'span',
                { className: 'tse-basis' },
                estimate === null ? t('panel.basisNone') : t('panel.basis', { count: estimate.turns }),
              ),
            ),
            h('div', { className: 'tse-rule', 'aria-hidden': true }),
            h(
              'dl',
              { className: 'tse-rows' },
              rows.flatMap(([label, value]) => [
                h('dt', { key: `l-${label}` }, label),
                h('dd', { key: `v-${label}` }, value),
              ]),
            ),
            h(
              'button',
              { type: 'button', className: 'tse-close', 'aria-label': t('panel.close'), onClick: onClose },
              '×',
            ),
          ),
          document.body,
        )
      }

      // ==================================================================
      // Strip — the ambient entry under the composer card.
      // ==================================================================
      function TaskEstimateStrip({ useProjection, useTaskWindow, t }) {
        const view = useTaskWindow(foldCurrentTask, sameReading)
        const stats = useProjection('sessionStats')
        const usage = useProjection('tokenUsage')

        const anchorRef = useRef(null)
        const [open, setOpen] = useState(false)
        const [now, setNow] = useState(() => Date.now())

        const running = view !== null && view !== undefined && view.endedAt === null

        // A Turn's elapsed time is wall time, and no event commits while a model
        // call streams, so the clock ticks locally and re-anchors on the durable
        // `turn/start` time the fold publishes.
        useEffect(() => {
          if (!running) return undefined
          setNow(Date.now())
          const id = setInterval(() => setNow(Date.now()), 1000)
          return () => clearInterval(id)
        }, [running, view === null || view === undefined ? null : view.turn])

        const close = useCallback(() => setOpen(false), [])

        if (view === null || view === undefined) return null

        const elapsedMs = running ? Math.max(0, now - view.startedAt) : Math.max(0, view.endedAt - view.startedAt)

        // The estimate is this Session's own per-Turn average: whole-log model
        // plus tool time over the Turns that closed at least one step, paired
        // with the whole-log token total. `llmMs` covers only steps that
        // assembled a message, so the figure is a working-time average, not a
        // wall-clock promise. Both projections are required — half an estimate
        // would read as a real figure.
        let estimate = null
        if (stats !== undefined && stats !== null && stats.turns > 0 && usage !== undefined && usage !== null) {
          const totalMs = stats.llmMs + stats.toolMs
          const baseTokens =
            usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens + usage.outputTokens
          estimate = {
            turns: stats.turns,
            ms: totalMs / stats.turns,
            tokens: baseTokens / stats.turns,
          }
        }

        const session =
          usage === undefined || usage === null
            ? null
            : {
                tokens: formatTokens(
                  usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens + usage.outputTokens,
                  t,
                ),
                time:
                  stats === undefined || stats === null
                    ? formatDuration(0, t)
                    : formatDuration(stats.llmMs + stats.toolMs, t),
              }

        const elapsedText = formatDuration(elapsedMs, t)
        const tokenText = formatTokens(totalOf(view), t)
        const aria =
          estimate === null
            ? t('strip.aria', { time: elapsedText, tokens: tokenText })
            : t('strip.ariaEstimate', {
                time: elapsedText,
                tokens: tokenText,
                estTime: formatDuration(estimate.ms, t),
                estTokens: formatTokens(estimate.tokens, t),
              })

        return h(
          React.Fragment,
          null,
          h(
            'span',
            { ref: anchorRef, className: 'tse-anchor', 'data-composer-stat': 'task-estimate' },
            h(
              'button',
              {
                type: 'button',
                className: 'tse-pill',
                'aria-label': aria,
                'aria-haspopup': 'dialog',
                'aria-expanded': open,
                title: aria,
                onClick: () => setOpen((value) => !value),
              },
              h(ClockGlyph, null),
              h('span', { className: 'tse-reading' }, elapsedText),
              h('span', { className: 'tse-sep', 'aria-hidden': true }, '·'),
              h(TokenGlyph, null),
              h('span', { className: 'tse-reading' }, tokenText),
              estimate === null
                ? null
                : h(
                    React.Fragment,
                    null,
                    h('span', { className: 'tse-sep', 'aria-hidden': true }, '·'),
                    h(
                      'span',
                      { className: 'tse-estimate' },
                      `≈${formatDuration(estimate.ms, t)}/${formatTokens(estimate.tokens, t)}`,
                    ),
                  ),
            ),
          ),
          open
            ? h(Panel, { anchorRef, view, elapsedMs, estimate, session, t, onClose: close })
            : null,
        )
      }

      // ==================================================================
      // Module
      // ==================================================================
      return {
        inject: ['slots', 'locale', 'sessions'],
        apply(ctx) {
          ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'task-estimate-dictionaries')
          ctx.effect(insertStyles, 'task-estimate-styles')
          ctx.effect(
            () =>
              ctx.slots.inject('conversation.composer.dock', () =>
                ctx.slots.register(
                  {
                    name: 'conversation.composer.dock',
                    id: 'task-estimate',
                    order: 2,
                    locale: NS,
                    inject: (sessionId) => {
                      const binding = ctx.sessions.binding(sessionId)
                      if (binding === undefined) {
                        throw new Error(`task-estimate: session "${sessionId}" is unavailable`)
                      }
                      // The Session's committed-event window, as an observable
                      // hook source. Folding it here is the window-scoped read
                      // the shipped stats strip also falls back to.
                      return { hooks: { taskWindow: binding.eventSource } }
                    },
                  },
                  TaskEstimateStrip,
                ),
              ),
            'task-estimate-strip',
          )
        },
      }
    })()


    // ==================================================================
    // Unit: MCP server manager
    // Source: dsh-mcp-manager/client.js
    // ==================================================================
    const mcpManager = (() => {
      const module = { exports: {} }
      const exports = module.exports
      const React = require('react')
      const { createElement: h, Fragment, useCallback, useEffect, useMemo, useRef, useState } = React

      const NS = 'settings.mcpManager'
      const inject = ['slots', 'locale']
      const API = '/api/mcp-manager'

      /* ------------------------------------------------------------ copy */
      const DICT = {
        zh: {
          nav: 'MCP 管理器',
          title: 'MCP 管理器',
          intro: '集中管理外部 MCP 服务器。改动会写入本 profile 的补丁文件并由热重载即时生效，无需手写 YAML。',
          add: '添加服务器',
          edit: '编辑',
          remove: '删除',
          cancel: '取消',
          save: '保存',
          reload: '重新应用',
          refresh: '刷新',
          loading: '正在加载…',
          loadFailed: '无法读取 MCP 管理器后端',
          retry: '重试',
          empty: '还没有配置任何 MCP 服务器。点击“添加服务器”开始。',
          confirmRemove: '确定要删除这个服务器吗？它的工具会立即从模型工具列表中移除。',
          saved: '已保存，正在应用…',
          removed: '已删除',
          reloaded: '已重新应用清单',
          enabled: '已启用',
          disabled: '已停用',
          enable: '启用',
          disable: '停用',
          tools: '已注册工具',
          noTools: '暂无已注册工具',
          noToolsConnected: '连接正常，但该服务器没有提供工具',
          noToolsClash: '工具被同名外部行占用；给这里的服务器改名即可。',
          name: '名称',
          nameHint: '1-32 位字母、数字、下划线或连字符；工具名会变成 mcp__名称__工具名。',
          transport: '传输方式',
          command: '命令',
          commandHint: '例如 npx、uvx，或一个绝对路径。',
          args: '参数',
          argsHint: '每行一个参数。',
          env: '环境变量',
          envHint: '每行 KEY=VALUE。值以 !!js 开头时按表达式写入，例如 !!js process.env.GITHUB_TOKEN。',
          cwd: '工作目录',
          url: '服务地址',
          headers: '请求头',
          headersHint: '每行 Name: Value。',
          timeout: '调用超时（毫秒）',
          failOnStartup: '连接失败时让插件激活失败',
          status: '状态',
          patchPath: '补丁文件',
          storePath: '清单文件',
          external: '外部补丁',
          externalHint: '由 home 补丁或手写配置挂载，本插件只读显示；同名会阻止这里新增的服务器。',
          nameClash: '名称冲突',
          nameClashHint: '外部补丁已经挂载了同名服务器“{name}”；请给这里的服务器改名，或手动编辑补丁文件。',
          'status.connected': '已连接',
          'status.connected-empty': '已连接（无工具）',
          'status.disabled': '已停用',
          'status.pending': '等待挂载',
          'status.loading': '正在连接',
          'status.failed': '连接失败',
          'status.unknown': '未知',
          required: '此项必填',
          invalidName: '名称必须是 1-32 位字母、数字、下划线或连字符',
          invalidUrl: '请填写 http(s) 开头的地址',
          permTitle: 'MCP 调用权限',
          permIntro: '决定模型调用 MCP 工具时是否需要你确认。确认走 dsh 的审批通道，本插件不会自行放行。',
          'perm.follow': '跟随工作区权限',
          'perm.followHint': '会话选“完全访问”时不打扰；其它挡位逐个确认。',
          'perm.normal': '普通',
          'perm.normalHint': '每个 MCP 调用都要求确认，与会话挡位无关。',
          'perm.full': '始终允许完整权限',
          'perm.fullHint': 'MCP 调用不再请求确认。文件与命令仍受会话沙箱约束。',
          permSaved: '权限挡位已保存',
          permSession: '当前会话权限挡位',
          permNone: '未获取到会话信息（在对话里发起一次调用后刷新）',
          permConfirmTitle: '管理操作需要确认',
          permConfirmHint: '模型增删改 MCP 服务器或改挡位时先问你；在设置页手动操作不受影响。',
          permConfirmSaved: '管理确认设置已保存',
        },
        en: {
          nav: 'MCP Manager',
          title: 'MCP Manager',
          intro: 'Manage external MCP servers in one place. Changes are written to this profile’s patch file and applied live by hot reload — no YAML editing.',
          add: 'Add server',
          edit: 'Edit',
          remove: 'Remove',
          cancel: 'Cancel',
          save: 'Save',
          reload: 'Re-apply',
          refresh: 'Refresh',
          loading: 'Loading…',
          loadFailed: 'Could not reach the MCP manager backend',
          retry: 'Retry',
          empty: 'No MCP servers configured yet. Choose “Add server” to start.',
          confirmRemove: 'Remove this server? Its tools disappear from the model tool list immediately.',
          saved: 'Saved; applying…',
          removed: 'Removed',
          reloaded: 'Manifest re-applied',
          reloadRestarted: 'Restarted {count} MCP server(s); reconnecting…',
          reloadFailed: '{count} server(s) failed to restart; see the error below',
          reloadRestarted: '已重启 {count} 个 MCP 服务器，正在重新连接…',
          reloadFailed: '{count} 个服务器重启失败，见下方错误',
          enabled: 'Enabled',
          disabled: 'Disabled',
          enable: 'Enable',
          disable: 'Disable',
          tools: 'Registered tools',
          noTools: 'No tools registered yet',
          noToolsConnected: 'Connected, but the server publishes no tools',
          noToolsClash: 'Tools are taken by a same-named external row; rename this server.',
          name: 'Name',
          nameHint: '1-32 letters, digits, underscore or hyphen; tools become mcp__name__tool.',
          transport: 'Transport',
          command: 'Command',
          commandHint: 'For example npx, uvx, or an absolute path.',
          args: 'Arguments',
          argsHint: 'One argument per line.',
          env: 'Environment',
          envHint: 'One KEY=VALUE per line. A value starting with !!js is written as an expression, e.g. !!js process.env.GITHUB_TOKEN.',
          cwd: 'Working directory',
          url: 'URL',
          headers: 'Headers',
          headersHint: 'One Name: Value per line.',
          timeout: 'Call timeout (ms)',
          failOnStartup: 'Fail plugin activation when the first connection fails',
          status: 'Status',
          patchPath: 'Patch file',
          storePath: 'Manifest file',
          external: 'External patch',
          externalHint: 'Mounted from the home patch or a hand edit; shown read-only. The same name blocks a server added here.',
          nameClash: 'Name clash',
          nameClashHint: 'An external patch already mounts the server “{name}”; rename this one or edit the patch file by hand.',
          'status.connected': 'Connected',
          'status.connected-empty': 'Connected (no tools)',
          'status.disabled': 'Disabled',
          'status.pending': 'Awaiting mount',
          'status.loading': 'Connecting',
          'status.failed': 'Connection failed',
          'status.unknown': 'Unknown',
          required: 'Required',
          invalidName: 'Name must be 1-32 letters, digits, underscore or hyphen',
          invalidUrl: 'Enter an http(s) URL',
          permTitle: 'MCP call permission',
          permIntro: 'Decides whether a model call to an MCP tool asks you first. Confirmations run through the dsh approval channel; this plugin never grants on its own.',
          'perm.follow': 'Follow workspace permission',
          'perm.followHint': 'Unattended while the session selects full access; every other session preset confirms each call.',
          'perm.normal': 'Normal',
          'perm.normalHint': 'Every MCP call asks for confirmation, regardless of the session preset.',
          'perm.full': 'Always allow full permission',
          'perm.fullHint': 'MCP calls never ask. Files and commands stay confined by the session sandbox.',
          permSaved: 'Permission stance saved',
          permSession: 'Current session stance',
          permNone: 'No session info (run a call in a chat, then refresh)',
          permConfirmTitle: 'Confirm management actions',
          permConfirmHint: 'The model asks before adding, removing, or changing MCP servers and stances. Manual changes on this page are unaffected.',
          permConfirmSaved: 'Management confirmation saved',
        },
      }

      const CSS = `
  /* The panel is rendered in two places: as a settings section, where the host
     supplies the page padding, and as a main view of its own, where nothing
     does. The padding and the centred column therefore belong to the panel, and
     the same numbers the recycle bin uses keep the two pages aligned. */
  .mcpm_page{padding:24px 16px;box-sizing:border-box;background:var(--dsw-alias-bg-base);height:100%;overflow:auto}
  .mcpm_section{max-width:760px;margin:0 auto;color:var(--dsw-alias-label-primary);flex-direction:column;gap:16px;display:flex}
  .mcpm_head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
  .mcpm_heading{margin:0;font-size:16px;font-weight:500;line-height:24px;color:var(--dsw-alias-label-primary)}
  .mcpm_intro{color:var(--dsw-alias-label-tertiary);margin:0;font-size:14px;line-height:22px;max-width:560px}
  .mcpm_actions{display:flex;gap:8px;flex-shrink:0}

  /* Buttons: host sizing (36px, radius-md), hairline border, explicit focus ring. */
  .mcpm_btn{box-sizing:border-box;height:36px;font:inherit;font-size:13px;line-height:20px;cursor:pointer;
    border-radius:var(--dsw-radius-md);padding:0 14px;display:inline-flex;align-items:center;justify-content:center;gap:6px;
    border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);
    transition:background .12s ease,border-color .12s ease}
  .mcpm_btn:hover:not([disabled]){background:var(--dsw-alias-interactive-bg-hover)}
  .mcpm_btn:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
  .mcpm_btn[disabled]{opacity:.5;cursor:default}
  .mcpm_btnPrimary{background:var(--dsw-alias-brand-primary);border-color:transparent;color:var(--dsw-alias-label-primary)}
  .mcpm_btnPrimary:hover:not([disabled]){filter:brightness(1.08)}
  .mcpm_btnDanger{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-border-l2)}
  .mcpm_btnDanger:hover:not([disabled]){background:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-bg-base)}

  /* Cards: the host settings-card surface, not a raw border box. */
  .mcpm_cards{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none}
  .mcpm_card{border:.5px solid var(--dsw-alias-settings-card-stroke);background:var(--dsw-alias-settings-card-fill);
    border-radius:var(--dsw-radius-xl);padding:12px 14px;display:flex;flex-direction:column;gap:8px}
  .mcpm_cardTop{display:flex;align-items:center;gap:10px;justify-content:space-between}
  .mcpm_name{font-size:14px;font-weight:500;line-height:22px;font-family:var(--dsw-font-mono,ui-monospace,monospace);color:var(--dsw-alias-label-primary)}
  .mcpm_cardActions{display:flex;gap:8px;flex-shrink:0;align-items:center}
  .mcpm_meta{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;font-family:var(--dsw-font-mono,ui-monospace,monospace);word-break:break-all}

  /* Switch: host-sized track with a real knob, using host state colours. */
  .mcpm_switch{position:relative;display:inline-flex;width:36px;height:20px;flex-shrink:0;cursor:pointer}
  .mcpm_switch input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:inherit}
  .mcpm_switchTrack{border-radius:999px;width:100%;pointer-events:none;background:var(--dsw-alias-state-idle-primary);
    border:.5px solid var(--dsw-alias-border-l2);transition:background .15s ease,border-color .15s ease;position:relative}
  .mcpm_switchThumb{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;box-sizing:border-box;
    background:var(--dsw-alias-bg-base);transition:transform .15s ease}
  .mcpm_switch input:checked+.mcpm_switchTrack{background:var(--dsw-alias-brand-primary);border-color:transparent}
  .mcpm_switch input:checked+.mcpm_switchTrack .mcpm_switchThumb{transform:translateX(16px)}
  .mcpm_switch input:focus-visible+.mcpm_switchTrack{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
  .mcpm_switchDisabled{opacity:.5;cursor:default}

  /* Status badges: host radius-xs pills tinted by state. */
  .mcpm_badge{font-size:11px;line-height:16px;border-radius:var(--dsw-radius-xs);padding:2px 8px;
    border:.5px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-secondary);white-space:nowrap;flex:none}
  .mcpm_badge[data-state=connected]{color:var(--dsw-alias-state-success-primary);border-color:currentColor}
  .mcpm_badge[data-state=connected-empty]{color:var(--dsw-alias-brand-primary);border-color:currentColor}
  .mcpm_badge[data-state=failed]{color:var(--dsw-alias-state-error-primary);border-color:currentColor}
  .mcpm_badge[data-state=disabled]{color:var(--dsw-alias-label-tertiary)}

  .mcpm_tools{display:flex;flex-wrap:wrap;gap:6px}
  .mcpm_tool{font-size:11px;line-height:16px;font-family:var(--dsw-font-mono,ui-monospace,monospace);
    border-radius:var(--dsw-radius-xs);padding:2px 6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
  .mcpm_empty{color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:20px;
    border:.5px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xl);padding:20px;text-align:center}

  /* Form */
  .mcpm_form{border:.5px solid var(--dsw-alias-settings-card-stroke);background:var(--dsw-alias-settings-card-fill);
    border-radius:var(--dsw-radius-xl);padding:14px;display:flex;flex-direction:column;gap:12px}
  .mcpm_row{display:flex;flex-direction:column;gap:4px}
  .mcpm_rowInline{flex-direction:row;align-items:center;gap:8px}
  .mcpm_label{font-size:12px;font-weight:500;line-height:18px;color:var(--dsw-alias-label-secondary)}
  .mcpm_hint{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}
  .mcpm_input,.mcpm_select,.mcpm_textarea{box-sizing:border-box;font:inherit;font-size:13px;line-height:20px;
    padding:7px 10px;border-radius:var(--dsw-radius-md);border:.5px solid var(--dsw-alias-border-l2);
    background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);width:100%}
  .mcpm_textarea{font-family:var(--dsw-font-mono,ui-monospace,monospace);min-height:64px;resize:vertical}
  .mcpm_input:focus-visible,.mcpm_select:focus-visible,.mcpm_textarea:focus-visible{
    outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
  .mcpm_error{color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}
  .mcpm_note{font-size:12px;line-height:18px;border-radius:var(--dsw-radius-md);padding:8px 10px;
    background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
  .mcpm_footer{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);
    font-family:var(--dsw-font-mono,ui-monospace,monospace);word-break:break-all}

  /* Permission panel: a host card holding a segmented picker and a switch row. */
  .mcpm_perm{border:.5px solid var(--dsw-alias-settings-card-stroke);background:var(--dsw-alias-settings-card-fill);
    border-radius:var(--dsw-radius-xl);padding:12px 14px;display:flex;flex-direction:column;gap:10px}
  .mcpm_permHead{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
  .mcpm_permTitle{font-size:14px;font-weight:500;line-height:22px;color:var(--dsw-alias-label-primary)}
  .mcpm_seg{display:flex;gap:3px;flex-wrap:wrap;padding:3px;border-radius:var(--dsw-radius-lg);
    background:var(--dsw-alias-bg-layer-2);width:fit-content;max-width:100%}
  .mcpm_segBtn{box-sizing:border-box;font:inherit;font-size:13px;line-height:20px;cursor:pointer;
    border-radius:var(--dsw-radius-md);padding:6px 14px;border:none;background:transparent;
    color:var(--dsw-alias-label-secondary);transition:background .12s ease,color .12s ease}
  .mcpm_segBtn:hover:not([disabled]):not([aria-checked=true]){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
  .mcpm_segBtn:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
  .mcpm_segBtn[disabled]{cursor:default}
  .mcpm_segBtn[aria-checked=true]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);
    font-weight:500;box-shadow:0 1px 2px var(--dsw-alias-border-l2)}
  .mcpm_permHint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
  .mcpm_permSession{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}
  .mcpm_permRow{display:flex;align-items:center;justify-content:space-between;gap:12px;
    padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l1)}
  .mcpm_permRowText{display:flex;flex-direction:column;gap:2px;min-width:0}
  .mcpm_permRowTitle{font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary)}
  `

      /* ----------------------------------------------------------- helpers */

      async function api(path, options) {
        const { timeout = 15000, ...rest } = options ?? {}
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), timeout)
        try {
          const response = await fetch(`${API}${path}`, { ...rest, signal: controller.signal })
          let payload
          try {
            payload = await response.json()
          } catch {
            throw new Error(`HTTP ${response.status}`)
          }
          if (!response.ok || payload?.ok === false) throw new Error(payload?.error ?? `HTTP ${response.status}`)
          return payload
        } finally {
          clearTimeout(timer)
        }
      }

      function localeTag(ctx) {
        try {
          const snapshot = typeof ctx.locale?.getLocale === 'function' ? ctx.locale.getLocale() : ctx.locale?.getSnapshot?.()
          const value = snapshot?.active ?? ctx.locale?.locale
          return typeof value === 'string' ? value : document.documentElement.lang || 'zh'
        } catch {
          return 'zh'
        }
      }

      /** Map one live status record onto its badge state. */
      function statusOf(server, live) {
        const record = live?.[server.id]
        if (record === undefined) return server.enabled === false ? 'disabled' : 'unknown'
        // A probe that found the connection down is a failure, even when the
        // row itself is still active and reports no tools.
        if (record.connection === 'disconnected') return 'failed'
        return record.status
      }

      /* ------------------------------------------------------------- forms */

      const EMPTY_DRAFT = {
        id: '', transport: 'stdio', command: '', args: '', env: '', cwd: '',
        url: '', headers: '', toolCallTimeoutMs: '', failOnStartupError: false,
      }

      /** `KEY=VALUE` lines to an object; the first `=` separates. */
      function parseEnv(text) {
        const out = {}
        for (const raw of String(text).split('\n')) {
          const line = raw.trim()
          if (line === '' || line.startsWith('#')) continue
          const at = line.indexOf('=')
          if (at <= 0) continue
          out[line.slice(0, at).trim()] = line.slice(at + 1).trim()
        }
        return out
      }

      /** `Name: Value` lines to an object; the first `:` separates. */
      function parseHeaders(text) {
        const out = {}
        for (const raw of String(text).split('\n')) {
          const line = raw.trim()
          if (line === '') continue
          const at = line.indexOf(':')
          if (at <= 0) continue
          out[line.slice(0, at).trim()] = line.slice(at + 1).trim()
        }
        return out
      }

      function linesOf(map) {
        return Object.entries(map ?? {}).map(([key, value]) => `${key}=${value}`).join('\n')
      }

      function headerLinesOf(map) {
        return Object.entries(map ?? {}).map(([key, value]) => `${key}: ${value}`).join('\n')
      }

      function draftOf(server) {
        if (server === undefined) return { ...EMPTY_DRAFT }
        return {
          id: server.id ?? '',
          transport: server.transport === 'streamable-http' ? 'streamable-http' : 'stdio',
          command: server.command ?? '',
          args: (server.args ?? []).join('\n'),
          env: linesOf(server.env),
          cwd: server.cwd ?? '',
          url: server.url ?? '',
          headers: headerLinesOf(server.headers),
          toolCallTimeoutMs: server.toolCallTimeoutMs === undefined ? '' : String(server.toolCallTimeoutMs),
          failOnStartupError: server.failOnStartupError === true,
        }
      }

      /** Turn a draft into the JSON body the Host half validates; empty optional fields are omitted. */
      function bodyOf(draft, originalId) {
        const body = {
          id: draft.id.trim(),
          transport: draft.transport,
          enabled: true,
          failOnStartupError: draft.failOnStartupError === true,
        }
        if (originalId !== undefined) body.originalId = originalId
        if (draft.transport === 'stdio') {
          body.command = draft.command.trim()
          const args = String(draft.args).split('\n').map((line) => line.trim()).filter((line) => line !== '')
          if (args.length > 0) body.args = args
          const env = parseEnv(draft.env)
          if (Object.keys(env).length > 0) body.env = env
          if (draft.cwd.trim() !== '') body.cwd = draft.cwd.trim()
        } else {
          body.url = draft.url.trim()
          const headers = parseHeaders(draft.headers)
          if (Object.keys(headers).length > 0) body.headers = headers
        }
        const timeout = Number(draft.toolCallTimeoutMs)
        if (Number.isFinite(timeout) && timeout > 0) body.toolCallTimeoutMs = timeout
        return body
      }

      function validateDraft(draft, t) {
        if (!/^[A-Za-z0-9_-]{1,32}$/u.test(draft.id.trim())) return t('invalidName')
        if (draft.transport === 'stdio') {
          if (draft.command.trim() === '') return t('required')
        } else if (!/^https?:\/\//iu.test(draft.url.trim())) {
          return t('invalidUrl')
        }
        return undefined
      }

      /* ---------------------------------------------------------- components */

      function Field(props) {
        const { label, hint, children, inline } = props
        return h('div', { className: inline ? 'mcpm_row mcpm_rowInline' : 'mcpm_row' },
          h('label', { className: 'mcpm_label' }, label),
          children,
          hint !== undefined ? h('span', { className: 'mcpm_hint' }, hint) : null)
      }

      /** Tool chips, capped so a 170-tool server cannot flood the page. */
      function ToolChips(props) {
        const { names } = props
        if (names.length === 0) return null
        const shown = names.slice(0, 24)
        return h('div', { className: 'mcpm_tools' },
          shown.map((toolName) => h('span', { className: 'mcpm_tool', key: toolName }, toolName)),
          names.length > shown.length ? h('span', { className: 'mcpm_tool' }, `+${names.length - shown.length}`) : null)
      }

      /** An accessible on/off switch (checkbox styled as a slider). */
      function Switch(props) {
        const { checked, disabled, onChange, label } = props
        return h('label', { className: 'mcpm_switch' + (disabled ? ' mcpm_switchDisabled' : ''), title: label },
          h('input', {
            type: 'checkbox', role: 'switch', checked: !!checked, disabled: !!disabled, 'aria-label': label,
            onChange: (event) => onChange(event.target.checked),
          }),
          h('span', { className: 'mcpm_switchTrack' }, h('span', { className: 'mcpm_switchThumb' })))
      }

      function ServerCard(props) {
        const { server, live, t, busy, onEdit, onToggle, onRemove } = props
        const record = live?.[server.id]
        const state = statusOf(server, live)
        const tools = record?.tools ?? []
        const summary = server.transport === 'stdio'
          ? `${server.command ?? ''} ${(server.args ?? []).join(' ')}`.trim()
          : server.url ?? ''
        return h('li', { className: 'mcpm_card' },
          h('div', { className: 'mcpm_cardTop' },
            h('span', { className: 'mcpm_name' }, server.id),
            h('div', { className: 'mcpm_cardActions' },
              h('span', { className: 'mcpm_badge', 'data-state': state }, t(`status.${state}`)),
              h(Switch, {
                checked: server.enabled !== false, disabled: busy,
                label: server.enabled === false ? t('enable') : t('disable'),
                onChange: (next) => onToggle(server, next),
              }),
              h('button', { type: 'button', className: 'mcpm_btn', disabled: busy, onClick: () => onEdit(server) }, t('edit')),
              h('button', { type: 'button', className: 'mcpm_btn mcpm_btnDanger', disabled: busy, onClick: () => onRemove(server) }, t('remove')))),
          h('div', { className: 'mcpm_meta' }, `${server.transport} · ${summary}`),
          record?.nameClash === true
            ? h('div', { className: 'mcpm_error' }, `⚠ ${t('nameClash')}: ${t('nameClashHint').replace('{name}', server.id)}`)
            : null,
          record?.error !== undefined && record?.error !== null
            ? h('div', { className: 'mcpm_error', title: record.error }, `⚠ ${record.error}`)
            : null,
          tools.length > 0
            ? h(ToolChips, { names: tools })
            : h('div', { className: 'mcpm_hint' },
              record?.nameClash === true
                ? t('noToolsClash')
                : record?.connection === 'connected'
                  ? t('noToolsConnected')
                  : t('noTools')))
      }

      /** One external (home-patch / hand-written) MCP row, read-only. */
      function ExternalCard(props) {
        const { row, t } = props
        const state = ['connected', 'connected-empty', 'disabled', 'failed', 'pending', 'loading', 'unknown'].includes(row.status) ? row.status : 'unknown'
        return h('li', { className: 'mcpm_card' },
          h('div', { className: 'mcpm_cardTop' },
            h('span', { className: 'mcpm_name' }, row.serverName ?? row.rowId),
            h('div', { className: 'mcpm_cardActions' },
              h('span', { className: 'mcpm_badge', 'data-state': state }, t(`status.${state}`)),
              h('span', { className: 'mcpm_badge' }, t('external')))),
          h('div', { className: 'mcpm_hint' }, t('externalHint')),
          row.error !== undefined && row.error !== null
            ? h('div', { className: 'mcpm_error', title: row.error }, `⚠ ${row.error}`)
            : null,
          h(ToolChips, { names: row.tools ?? [] }))
      }

      function ServerForm(props) {
        const { initial, originalId, t, busy, onCancel, onSubmit } = props
        const [draft, setDraft] = useState(() => draftOf(initial))
        const [error, setError] = useState(undefined)
        const set = useCallback((patch) => setDraft((current) => ({ ...current, ...patch })), [])

        const submit = useCallback((event) => {
          event.preventDefault()
          const problem = validateDraft(draft, t)
          if (problem !== undefined) {
            setError(problem)
            return
          }
          setError(undefined)
          onSubmit(bodyOf(draft, originalId))
        }, [draft, onSubmit, originalId, t])

        return h('form', { className: 'mcpm_form', onSubmit: submit },
          h(Field, { label: t('name'), hint: t('nameHint') },
            h('input', {
              className: 'mcpm_input', value: draft.id, disabled: originalId !== undefined,
              onChange: (event) => set({ id: event.target.value }),
            })),
          h(Field, { label: t('transport') },
            h('select', {
              className: 'mcpm_select', value: draft.transport,
              onChange: (event) => set({ transport: event.target.value }),
            },
            h('option', { value: 'stdio' }, 'stdio'),
            h('option', { value: 'streamable-http' }, 'streamable-http'))),
          draft.transport === 'stdio' ? h(Fragment, null,
            h(Field, { label: t('command'), hint: t('commandHint') },
              h('input', { className: 'mcpm_input', value: draft.command, onChange: (event) => set({ command: event.target.value }) })),
            h(Field, { label: t('args'), hint: t('argsHint') },
              h('textarea', { className: 'mcpm_textarea', value: draft.args, onChange: (event) => set({ args: event.target.value }) })),
            h(Field, { label: t('env'), hint: t('envHint') },
              h('textarea', { className: 'mcpm_textarea', value: draft.env, onChange: (event) => set({ env: event.target.value }) })),
            h(Field, { label: t('cwd') },
              h('input', { className: 'mcpm_input', value: draft.cwd, onChange: (event) => set({ cwd: event.target.value }) })))
            : h(Fragment, null,
              h(Field, { label: t('url') },
                h('input', { className: 'mcpm_input', value: draft.url, onChange: (event) => set({ url: event.target.value }) })),
              h(Field, { label: t('headers'), hint: t('headersHint') },
                h('textarea', { className: 'mcpm_textarea', value: draft.headers, onChange: (event) => set({ headers: event.target.value }) }))),
          h(Field, { label: t('timeout') },
            h('input', {
              className: 'mcpm_input', inputMode: 'numeric', value: draft.toolCallTimeoutMs,
              onChange: (event) => set({ toolCallTimeoutMs: event.target.value }),
            })),
          h('label', { className: 'mcpm_row mcpm_rowInline' },
            h('input', {
              type: 'checkbox', checked: draft.failOnStartupError,
              onChange: (event) => set({ failOnStartupError: event.target.checked }),
            }),
            h('span', { className: 'mcpm_label' }, t('failOnStartup'))),
          error !== undefined ? h('div', { className: 'mcpm_error' }, error) : null,
          h('div', { className: 'mcpm_actions' },
            h('button', { type: 'submit', className: 'mcpm_btn mcpm_btnPrimary', disabled: busy }, t('save')),
            h('button', { type: 'button', className: 'mcpm_btn', disabled: busy, onClick: onCancel }, t('cancel'))))
      }

      /** Accessible radio group: the three MCP permission stances. */
      function PermissionPanel(props) {
        const { value, modes, session, confirmManagement, t, busy, onPick, onToggleConfirm } = props
        const shown = modes.length > 0 ? modes : ['follow', 'normal', 'full']
        const sessionText = session === undefined || session.preset == null
          ? t('permNone')
          : `${session.preset}${session.approvalPolicy ? ` · ${session.approvalPolicy}` : ''}`
        return h('div', { className: 'mcpm_perm' },
          h('div', { className: 'mcpm_permHead' },
            h('span', { className: 'mcpm_permTitle' }, t('permTitle')),
            h('span', { className: 'mcpm_permSession' }, `${t('permSession')}: ${sessionText}`)),
          h('div', {
            className: 'mcpm_seg', role: 'radiogroup', 'aria-label': t('permTitle'),
          }, shown.map((mode) => h('button', {
            key: mode,
            type: 'button',
            className: 'mcpm_segBtn',
            role: 'radio',
            'aria-checked': mode === value,
            disabled: busy,
            onClick: () => { if (mode !== value) onPick(mode) },
          }, t(`perm.${mode}`)))),
          h('div', { className: 'mcpm_permHint' }, t(`perm.${value}Hint`)),
          h('div', { className: 'mcpm_permHint' }, t('permIntro')),
          h('div', { className: 'mcpm_permRow' },
            h('div', { className: 'mcpm_permRowText' },
              h('span', { className: 'mcpm_permRowTitle' }, t('permConfirmTitle')),
              h('span', { className: 'mcpm_permHint' }, t('permConfirmHint'))),
            h(Switch, {
              checked: confirmManagement !== false,
              disabled: busy,
              label: t('permConfirmTitle'),
              onChange: (next) => onToggleConfirm(next),
            })))
      }

      function SettingsPage(props) {
        const { t } = props
        const [state, setState] = useState(undefined)
        const [error, setError] = useState(undefined)
        const [busy, setBusy] = useState(false)
        const [editing, setEditing] = useState(undefined)
        const [note, setNote] = useState(undefined)

        const load = useCallback(async () => {
          try {
            const payload = await api('/state')
            setState({
              servers: payload.servers ?? [],
              live: payload.live ?? {},
              externalServers: payload.externalServers ?? [],
              permission: payload.permission ?? 'follow',
              permissionModes: payload.permissionModes ?? ['follow', 'normal', 'full'],
              confirmManagement: payload.confirmManagement !== false,
              session: payload.session,
              patchPath: payload.patchPath,
              storePath: payload.storePath,
            })
            setError(undefined)
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause))
          }
        }, [])

        useEffect(() => { void load() }, [load])

        // A saved server is still `pending`/`loading` until the row mounts and
        // the bridge finishes connecting — seconds, not instantly. Poll while
        // any row sits in a transient state (capped, so a wedged server cannot
        // spin the page forever) instead of leaving "0 tools" on screen.
        //
        // The transient set includes the states a RESTART passes through: a
        // restarted row reports `disposed`/`unloading` before it comes back, and
        // a row that is up but has published no tools yet reports
        // `connected-empty`. Missing those left the page polling nothing and
        // showing a stale state until the whole application was restarted.
        const transientStates = ['pending', 'loading', 'unknown', 'disposed', 'unloading', 'connected-empty']
        const transient = (state?.servers ?? []).some((server) => {
          const record = state.live?.[server.id]
          if (record?.status === 'failed' && record.connection === 'disconnected') return false
          return transientStates.includes(record?.status)
        })
          || (state?.externalServers ?? []).some((row) => transientStates.includes(row.status))
        const pollCount = useRef(0)
        useEffect(() => {
          if (!transient) { pollCount.current = 0; return undefined }
          // ~60 s ceiling per settle window; a wedged server must not spin the page.
          const timer = setInterval(() => {
            pollCount.current += 1
            if (pollCount.current > 30) { clearInterval(timer); return }
            void load()
          }, 2000)
          return () => clearInterval(timer)
        }, [transient, load])

        /** Run one mutating call, then refresh so the live status catches up. */
        const mutate = useCallback(async (path, body, message) => {
          setBusy(true)
          setNote(undefined)
          try {
            const payload = await api(path, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body ?? {}),
              timeout: 30000,
            })
            setNote(message)
            setEditing(undefined)
            await load()
            return payload
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause))
            return undefined
          } finally {
            setBusy(false)
          }
        }, [load])

        const servers = state?.servers ?? []
        const live = state?.live ?? {}

        const onRemove = useCallback((server) => {
          if (typeof window.confirm === 'function' && !window.confirm(t('confirmRemove'))) return
          void mutate('/remove', { id: server.id }, t('removed'))
        }, [mutate, t])

        const onPickPermission = useCallback((mode) => {
          void mutate('/permission', { mode }, t('permSaved'))
        }, [mutate, t])

        const onToggleConfirm = useCallback((enabled) => {
          void mutate('/confirm-management', { enabled }, t('permConfirmSaved'))
        }, [mutate, t])

        const onReload = useCallback(async () => {
          const payload = await mutate('/reload', {}, t('reloaded'))
          // Say what actually happened: the button's value is that the rows are
          // restarted, not that a file was rewritten.
          const restart = payload?.result?.restart
          if (restart === undefined) return
          const restarted = (restart.rows ?? []).filter((row) => row.outcome === 'restarted').length
          const failed = (restart.rows ?? []).filter((row) => row.outcome === 'failed')
          if (failed.length > 0) {
            setNote(t('reloadFailed').replace('{count}', String(failed.length)))
            return
          }
          if (restarted > 0) setNote(t('reloadRestarted').replace('{count}', String(restarted)))
        }, [mutate, t])

        const header = h('div', { className: 'mcpm_head' },
          h('div', null,
            h('h2', { className: 'mcpm_heading' }, t('title')),
            h('p', { className: 'mcpm_intro' }, t('intro'))),
          h('div', { className: 'mcpm_actions' },
            h('button', {
              type: 'button', className: 'mcpm_btn', disabled: busy,
              onClick: () => void onReload(),
            }, t('reload')),
            h('button', {
              type: 'button', className: 'mcpm_btn', disabled: busy,
              onClick: () => { setEditing({ draft: undefined }); setNote(undefined) },
            }, t('add'))))

        if (error !== undefined && state === undefined) {
          return h('div', { className: 'mcpm_page' }, h('div', { className: 'mcpm_section' }, header,
            h('div', { className: 'mcpm_empty' },
              h('div', null, `${t('loadFailed')}: ${error}`),
              h('div', { style: { marginTop: '10px' } },
                h('button', { type: 'button', className: 'mcpm_btn', onClick: () => { setError(undefined); void load() } }, t('retry'))))))
        }
        if (state === undefined) {
          return h('div', { className: 'mcpm_page' },
            h('div', { className: 'mcpm_section' }, header, h('div', { className: 'mcpm_empty' }, t('loading'))))
        }

        return h('div', { className: 'mcpm_page' }, h('div', { className: 'mcpm_section' },
          header,
          error !== undefined ? h('div', { className: 'mcpm_error' }, error) : null,
          note !== undefined ? h('div', { className: 'mcpm_note' }, note) : null,
          h(PermissionPanel, {
            value: state.permission, modes: state.permissionModes, session: state.session,
            confirmManagement: state.confirmManagement, t, busy,
            onPick: onPickPermission,
            onToggleConfirm: onToggleConfirm,
          }),
          editing !== undefined
            ? h(ServerForm, {
              initial: editing.draft,
              originalId: editing.draft?.id,
              t, busy,
              onCancel: () => setEditing(undefined),
              onSubmit: (body) => void mutate('/save', body, t('saved')),
            })
            : null,
          servers.length === 0 && (state.externalServers ?? []).length === 0 && editing === undefined
            ? h('div', { className: 'mcpm_empty' }, t('empty'))
            : null,
          servers.length > 0
            ? h('ul', { className: 'mcpm_cards' }, servers.map((server) => h(ServerCard, {
              key: server.id, server, live, t, busy,
              onEdit: (target) => { setEditing({ draft: target }); setNote(undefined) },
              onToggle: (target, enabled) => void mutate('/toggle', { id: target.id, enabled }, enabled ? t('enabled') : t('disabled')),
              onRemove,
            })))
            : null,
          (state.externalServers ?? []).length > 0
            ? h('ul', { className: 'mcpm_cards' }, state.externalServers.map((row) => h(ExternalCard, { key: row.rowId, row, t })))
            : null,
          h('div', { className: 'mcpm_footer' },
            h('div', null, `${t('storePath')}: ${state.storePath ?? ''}`),
            h('div', null, `${t('patchPath')}: ${state.patchPath ?? ''}`)))
        )
      }

      /* ------------------------------------------------------------- apply */

      /** The sidebar glyph: a stack of server racks. */
      function ServerGlyph({ size = 14 }) {
        return h(
          'svg',
          {
            viewBox: '0 0 16 16',
            width: size,
            height: size,
            'aria-hidden': true,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            style: { display: 'block' },
          },
          h('rect', { x: 2.4, y: 2.6, width: 11.2, height: 4.2, rx: 1.1 }),
          h('rect', { x: 2.4, y: 9.2, width: 11.2, height: 4.2, rx: 1.1 }),
          h('path', { d: 'M4.9 4.7h.01M4.9 11.3h.01' }),
        )
      }

      function apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }), 'mcp-manager: dictionaries')

        ctx.effect(() => {
          const tag = document.createElement('style')
          tag.setAttribute('data-plugin', 'dsh-mcp-manager')
          tag.textContent = CSS
          document.head.appendChild(tag)
          return () => { try { tag.remove() } catch { /* already detached */ } }
        }, 'mcp-manager: styles')

        // The settings page is where this panel belongs when the host renders
        // one. Hosts that replaced the settings page with the plugin manager
        // have no such section, so the panel also gets a sidebar entry and a
        // main view of its own - the same shape the recycle bin uses.
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'mcp-manager',
          order: 42,
          label: () => t('nav'),
          locale: NS,
        }, (props) => h(SettingsPage, { ...props, locale: localeTag(ctx) })))

        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'mcp-manager',
        }, () => h(SettingsPage, { t, locale: localeTag(ctx) }))), 'mcp-manager: main panel')

        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'mcp-manager',
          order: 740,
          label: () => t('nav'),
          locale: NS,
        }, () => h(ServerGlyph, { size: 16 }))), 'mcp-manager: sidebar entry')
      }


      return { apply, inject }
    })()

    // ==================================================================
    // Feature switches
    // Source: src-onebox/client-features.js
    // ==================================================================

    /**
     * DSH 万宝箱 (dsh-onebox) — feature switches: browser half.
     *
     * Three things live here.
     *
     * `createUnitScope` makes a unit's registration reversible. Cordis' public
     * `Context` offers `effect`/`inject` but no "dispose this unit" handle, so the
     * scope handed to a unit is a thin recording façade: every disposer the unit
     * registers is kept, and calling `dispose()` runs them in reverse. A unit is
     * therefore never modified to be switchable — it registers exactly as it always
     * did, and the façade is what makes the registrations undoable.
     *
     * `createFeatureStore` is the single source of truth for which units are
     * mounted. It reads the persisted choice once, exposes a subscribable snapshot,
     * and writes changes back through the Host.
     *
     * `createFeaturesPanel` is the switch surface, registered in both places the
     * user asked for: the bundle page in Plugins, and a section in Settings. Both
     * instances share one component and one store, so the two views cannot disagree.
     */

    /** Feature ids, in display order. */
    const FEATURES = ['directory', 'openWith', 'recycleBin', 'estimates', 'mcp']

    const DEFAULTS = { directory: true, openWith: true, recycleBin: true, estimates: true, mcp: true }

    /**
     * Evidence that a skin already draws composer statistics itself.
     *
     * Two independent signals, because either one alone is brittle: the theme id
     * recorded in the snapshot, and the body attribute the skin publishes. The
     * composer reading is refused under such a skin so the page never shows two
     * sets of numbers side by side.
     */
    const SKINS_WITH_OWN_STATS = {
      ids: ['claude-style'],
      bodyAttributes: ['data-dsh-claude-style'],
    }

    /** Human-readable name for the skin, for the row's explanation. */
    const SKIN_LABEL = 'Claude Style'

    /**
     * Name the active skin, falling back to the shell's own vocabulary.
     *
     * The theme service reports a concrete id when it is reachable; otherwise the
     * shell's DOM marks tell us whether a skin is installed and which palette is
     * live. The panel says "follows the shell" rather than inventing a name.
     */
    function describeTheme(snapshot, t) {
      const skin =
        snapshot.appearance?.skin === true ||
        snapshot.blockedSkin === true ||
        (typeof document !== 'undefined' &&
          document?.body?.hasAttribute?.('data-dsh-claude-style'))
      if (skin === true) return SKIN_LABEL
      if (typeof snapshot.theme === 'string' && snapshot.theme !== '') return snapshot.theme
      return t('theme.unknown')
    }

    /** The live colour scheme, as the shell resolved it. */
    function schemeLabel(appearance, t) {
      if (appearance?.dark === true) return t('theme.dark')
      if (appearance?.dark === false) return t('theme.light')
      return t('theme.unknown')
    }

    const FEATURE_READ_PATH = './api/dsh-onebox/features/read'
    const FEATURE_WRITE_PATH = './api/dsh-onebox/features/write'

    /** Where the composer reading prefers to sit. */
    const SLOT_COMPOSER_DOCK = 'conversation.composer.dock'
    /** Where it moves when a skin already owns that place. */
    const SLOT_HEADER_ACTIONS = 'conversation.session.header.actions'

    function skinIdOwnsStats(themeId) {
      if (typeof themeId !== 'string' || themeId === '') return false
      return SKINS_WITH_OWN_STATS.ids.some((id) => themeId === id || themeId.startsWith(`${id}.`))
    }

    function skinAttributeOwnsStats(doc) {
      if (doc === undefined || doc === null || doc.body === undefined || doc.body === null) return false
      return SKINS_WITH_OWN_STATS.bodyAttributes.some((name) => doc.body.hasAttribute(name))
    }

    /**
     * Read the active theme id without ever throwing.
     *
     * The `theme` service is optional for a dynamic Client half, so this returns an
     * empty string when the service is not exposed; the DOM marks are the fallback.
     */
    function activeThemeId(ctx) {
      try {
        const theme = typeof ctx.get === 'function' ? ctx.get('theme') : undefined
        if (theme === undefined || theme === null || typeof theme.getTheme !== 'function') return ''
        const snapshot = theme.getTheme()
        // `active.id` is the concrete theme; `preference` may be `system`, which is
        // a mode rather than a skin and must not be reported as one.
        const id = snapshot?.active?.id
        return typeof id === 'string' ? id : ''
      } catch {
        return ''
      }
    }

    /**
     * Read the live appearance from the DOM.
     *
     * The shell publishes it there even when the `theme` service is out of reach:
     * `<html data-ds-theme-source>` carries the preference (`light`/`dark`/`system`)
     * and `<body data-ds-dark-theme>` carries the resolved scheme. This is the
     * fallback that keeps the plugin honest when the service is not exposed.
     */
    function readAppearance() {
      const doc = typeof document === 'undefined' ? undefined : document
      if (doc === undefined || doc === null) {
        return { preference: '', dark: null, source: 'none' }
      }
      const root = doc.documentElement
      const preference =
        typeof root?.dataset?.dsThemeSource === 'string' ? root.dataset.dsThemeSource : ''
      const dark = typeof doc.body?.hasAttribute === 'function' ? doc.body.hasAttribute('data-ds-dark-theme') : null
      return { preference, dark, source: preference !== '' || dark !== null ? 'dom' : 'none' }
    }

    /**
     * Name what shell this page is running under, best-effort.
     *
     * Order matters: a concrete theme id is the most informative, then the shell's
     * own preference mark, then the resolved colour scheme. The last two are read
     * from the DOM, so this answers even when the `theme` service is not exposed to
     * a dynamic Client half.
     */
    function describeObservedShell(appearance, themeId) {
      if (typeof themeId === 'string' && themeId !== '') return themeId
      if (typeof appearance?.preference === 'string' && appearance.preference !== '') return appearance.preference
      if (appearance?.dark === true) return 'dark'
      if (appearance?.dark === false) return 'light'
      return ''
    }

    /**
     * A scope whose registrations can all be undone at once.
     *
     * Units only ever reach for `effect`, `slots`, `locale`, `inject`, `logger` and
     * the injected services, so those are the members this façade intercepts; every
     * other property passes straight through to the real context.
     *
     * The disposal handle is returned alongside the scope rather than hung on it:
     * the scope is a Proxy over a live Context, so writing a property through it
     * would land on the shared context instead of on this unit's own scope.
     *
     * @returns `{ scope, dispose }` — hand `scope` to the unit, keep `dispose`.
     */
    function createUnitScope(ctx) {
      const disposers = []
      let disposed = false
      const overridden = new Map()

      const record = (dispose) => {
        if (typeof dispose === 'function') {
          if (disposed) {
            // A late registration (an async callback landing after disposal) is
            // undone immediately rather than leaking into the next mount.
            try {
              dispose()
            } catch {
              // Nothing useful to do; the unit is already gone.
            }
          } else {
            disposers.push(dispose)
          }
        }
        return dispose
      }

      const wrapMethod = (owner, name) => {
        const original = owner?.[name]
        if (typeof original !== 'function') return undefined
        return (...args) => record(original.apply(owner, args))
      }

      // ctx.effect(callback, label) -> disposer
      overridden.set('effect', wrapMethod(ctx, 'effect'))

      // ctx.inject(names, callback): the callback receives a recording scope of its
      // own, so effects registered inside it are recorded here too.
      overridden.set('inject', (names, callback) =>
        record(
          ctx.inject(names, (innerScope) => {
            if (typeof callback !== 'function') return undefined
            return callback(createUnitScope(innerScope).scope)
          }),
        ),
      )

      const proxyService = (owner, names) =>
        new Proxy(
          {},
          {
            get(_target, property) {
              if (names.includes(property)) {
                const wrapped = wrapMethod(owner, property)
                if (wrapped !== undefined) return wrapped
              }
              const value = owner?.[property]
              return typeof value === 'function' ? value.bind(owner) : value
            },
            has(_target, property) {
              return names.includes(property) || (owner !== undefined && owner !== null && property in owner)
            },
          },
        )

      overridden.set('slots', proxyService(ctx.slots, ['inject', 'register', 'select']))
      overridden.set('locale', proxyService(ctx.locale, ['register', 'extend']))

      const scope = new Proxy(
        {},
        {
          get(_target, property) {
            if (overridden.has(property)) return overridden.get(property)
            const value = ctx[property]
            return typeof value === 'function' ? value.bind(ctx) : value
          },
          has(_target, property) {
            return overridden.has(property) || property in ctx
          },
          set(_target, property, value) {
            ctx[property] = value
            return true
          },
        },
      )

      const dispose = () => {
        if (disposed) return
        disposed = true
        while (disposers.length > 0) {
          const undo = disposers.pop()
          try {
            undo()
          } catch (error) {
            console.error('[dsh-onebox] a unit registration did not undo cleanly', error)
          }
        }
      }

      return { scope, dispose }
    }

    /**
     * Return a scope whose single slot registration lands somewhere else.
     *
     * Only `from` is redirected; every other slot, effect and service passes through
     * untouched. The declaration keeps its own id and order, so the target slot
     * receives exactly the entry the unit meant to register.
     *
     * @param scope - the unit's recording scope.
     * @param from - the slot the unit asks for.
     * @param to - the slot to register into instead.
     */
    function redirectSlot(scope, from, to) {
      if (from === to) return scope

      const base = scope.slots
      const redirect = {
        inject(name, callback) {
          return base.inject(name === from ? to : name, callback)
        },
        register(declaration, component) {
          return base.register(declaration?.name === from ? { ...declaration, name: to } : declaration, component)
        },
      }

      const slots = new Proxy(
        {},
        {
          get(_target, property) {
            if (property in redirect) return redirect[property]
            const value = base?.[property]
            return typeof value === 'function' ? value.bind(base) : value
          },
          has(_target, property) {
            return property in redirect || (base !== undefined && base !== null && property in base)
          },
        },
      )

      return new Proxy(scope, {
        get(target, property) {
          if (property === 'slots') return slots
          const value = target[property]
          return typeof value === 'function' ? value.bind(target) : value
        },
        has(target, property) {
          return property === 'slots' || property in target
        },
      })
    }

    function createFeatureStore(ctx) {
      let features = { ...DEFAULTS }
      let theme = activeThemeId(ctx)
      let skinPresent = skinAttributeOwnsStats(typeof document === 'undefined' ? undefined : document)
      /** Live appearance, read from the theme service with a DOM fallback. */
      let appearance = readAppearance()
      let loaded = false
      let writing = null
      /** The theme id as last read from the Host, for the "did the live skin change" check. */
      let storedTheme = ''
      const listeners = new Set()

      const emit = () => {
        for (const listener of [...listeners]) {
          try {
            listener()
          } catch {
            // One failing listener must not stop the others.
          }
        }
      }

      const snapshot = () => ({
        features,
        theme,
        appearance,
        loaded,
        /**
         * Where the composer reading should sit.
         *
         * Under a skin that already draws its own statistics in the composer dock,
         * sitting beside it would show two sets of numbers in one place. The
         * reading is not dropped for that — it moves to the conversation header,
         * which the skin leaves alone. `because` names the skin, not the colour
         * preference: a skin can be installed and running while the palette is the
         * built-in `light`, and quoting the palette there reads as a mistake.
         */
        placement: (id) => {
          if (id !== 'estimates') return { slot: null, moved: false, because: null }
          if (skinPresent) return { slot: SLOT_HEADER_ACTIONS, moved: true, because: SKIN_LABEL }
          if (skinIdOwnsStats(theme)) return { slot: SLOT_HEADER_ACTIONS, moved: true, because: theme }
          return { slot: SLOT_COMPOSER_DOCK, moved: false, because: null }
        },
      })

      /** Re-observe the environment the placement depends on. */
      const refreshSkin = () => {
        const doc = typeof document === 'undefined' ? undefined : document
        const present = skinAttributeOwnsStats(doc)
        const nextAppearance = readAppearance()
        // The theme service is optional; the shell's DOM marks are the reliable
        // source, so the reported name prefers them over an empty service answer.
        const serviceId = activeThemeId(ctx)
        const next = serviceId !== '' ? serviceId : nextAppearance.preference
        const changed =
          present !== skinPresent ||
          next !== theme ||
          nextAppearance.preference !== appearance.preference ||
          nextAppearance.dark !== appearance.dark
        skinPresent = present
        theme = next
        appearance = nextAppearance
        if (changed) emit()
      }

      const persist = () => {
        // Serialize: the last state must win and writes must not interleave.
        if (writing !== null) return writing
        writing = Promise.resolve()
          .then(() =>
            fetch(FEATURE_WRITE_PATH, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ features, theme }),
            }),
          )
          .catch(() => {
            // A dead Host keeps the in-memory choice; the next write retries.
          })
          .finally(() => {
            writing = null
          })
        return writing
      }

      const apply = (next) => {
        const merged = { ...DEFAULTS }
        for (const name of FEATURES) {
          if (typeof next?.features?.[name] === 'boolean') merged[name] = next.features[name]
        }
        const themeNext = typeof next?.theme === 'string' && next.theme !== '' ? next.theme : theme
        if (typeof next?.theme === 'string') storedTheme = next.theme
        const changed = FEATURES.some((name) => merged[name] !== features[name]) || themeNext !== theme
        features = merged
        theme = themeNext
        if (changed) emit()
      }

      const set = (id, value) => {
        if (!FEATURES.includes(id)) return
        if (features[id] === value) return
        features = { ...features, [id]: value }
        emit()
        void persist()
      }

      const load = async () => {
        try {
          const response = await fetch(FEATURE_READ_PATH, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ theme }),
          })
          if (response.ok) apply(await response.json())
        } catch {
          // Keep the defaults when the Host cannot answer.
        } finally {
          if (!loaded) {
            loaded = true
            emit()
          }
        }
        // Record what this page actually observes once the stored state is known:
        // the theme service is optional, so the Host often has nothing to report and
        // only the browser can say which skin is live. Without this the stored
        // theme stays empty forever and the settings page cannot explain a move.
        refreshSkin()
        const observed = describeObservedShell(appearance, theme)
        if (observed !== '' && observed !== storedTheme) {
          storedTheme = observed
          void persist()
        }
      }

      const subscribe = (listener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      }

      return { snapshot, set, subscribe, load, refreshSkin, activeTheme: () => theme }
    }

    /**
     * The switch surface.
     *
     * Only `useState`/`useEffect` are used: the dynamic Client half receives a
     * restricted React surface (the inspector advertises `createElement`,
     * `useState`, `useEffect`), so a hook like `useSyncExternalStore` is not
     * guaranteed to exist and calling it would blank the whole section.
     *
     * The panel subscribes to the store in an effect and mirrors the snapshot into
     * local state, which keeps it correct under any React that provides the two
     * advertised hooks.
     */
    function createFeaturesPanel({ h, useState, useEffect, store, en, zh }) {
      function FeaturesPanel(props) {
        const [snapshot, setSnapshot] = useState(() => store.snapshot())

        useEffect(() => {
          // Re-read on every store change; the subscription is the panel's only
          // source of truth, so the two places it is mounted cannot drift apart.
          setSnapshot(store.snapshot())
          return store.subscribe(() => setSnapshot(store.snapshot()))
        }, [])

        const locale = typeof props?.locale === 'string' ? props.locale : 'zh'
        const copy = locale.startsWith('en') ? en : zh
        const t = (key) => copy[key] ?? key

        // `plugins.bundle.config` renders this component twice: once as the bundle
        // page (`view: 'page'`) and once as a one-line summary above the row list.
        // The summary must stay text-only, so it never renders the switch form.
        if (props?.view === 'summary') {
          const on = FEATURES.filter((id) => snapshot.features[id] === true).length
          return h('div', { className: 'dse-summary' }, `${t('panel.title')} · ${on}/${FEATURES.length}`)
        }

        const row = (id, titleKey, descKey) => {
          const placement = snapshot.placement(id)
          const on = snapshot.features[id] === true
          // A moved feature explains itself instead of sounding broken: it is on,
          // it simply lives somewhere the active skin does not already write.
          const description = placement.moved
            ? t('feature.estimates.moved').replace('{theme}', placement.because)
            : t(descKey)
          return h(
            'div',
            { className: 'dse-row', 'data-feature': id },
            h(
              'div',
              { className: 'dse-row-text' },
              h('div', { className: 'dse-row-title' }, t(titleKey)),
              h('div', { className: 'dse-row-desc' }, description),
            ),
            h(
              'button',
              {
                type: 'button',
                role: 'switch',
                className: 'dse-switch',
                'aria-checked': on,
                'aria-label': t(titleKey),
                'data-state': on ? 'on' : 'off',
                'data-moved': placement.moved ? 'true' : undefined,
                onClick: () => {
                  store.set(id, snapshot.features[id] !== true)
                  setSnapshot(store.snapshot())
                },
              },
              h('span', { className: 'dse-knob', 'aria-hidden': 'true' }),
            ),
          )
        }

        return h(
          'div',
          { className: 'dse-panel' },
          h('h2', { className: 'dse-panel-head' }, t('panel.title')),
          h('p', { className: 'dse-panel-desc' }, t('panel.desc')),
          h(
            'p',
            { className: 'dse-panel-theme' },
            t('panel.theme')
              .replace('{name}', describeTheme(snapshot, t))
              .replace('{scheme}', schemeLabel(snapshot.appearance, t)),
          ),
          h(
            'div',
            { className: 'dse-rows' },
            row('directory', 'feature.directory', 'feature.directory.desc'),
            row('openWith', 'feature.openWith', 'feature.openWith.desc'),
            row('recycleBin', 'feature.recycleBin', 'feature.recycleBin.desc'),
            row('estimates', 'feature.estimates', 'feature.estimates.desc'),
            row('mcp', 'feature.mcp', 'feature.mcp.desc'),
          ),
          h('p', { className: 'dse-panel-foot' }, t('panel.foot')),
        )
      }

      return FeaturesPanel
    }

    /** Dictionaries for the switch surface, under their own namespace. */
    const featureEn = {
      'section.title': 'DSH OneBox',
      'panel.title': 'Features',
      'panel.desc': 'Pick which parts of DSH OneBox run. A switched-off feature is not mounted at all, so it costs nothing until you turn it back on.',
      'panel.theme': 'Following the current theme: {name} · {scheme}.',
      'panel.foot': 'Changes apply immediately and are remembered for this profile.',
      'theme.unknown': 'the shell default',
      'theme.light': 'light',
      'theme.dark': 'dark',
      'feature.directory': 'Workspace directory switcher',
      'feature.directory.desc': 'Change the current task’s working directory from the conversation header, and claim tasks that fell out of their Workspace group.',
      'feature.openWith': 'Open-with and Send-to menu',
      'feature.openWith.desc': 'Add “Choose another program…” and “Send to” to the file context menu. Windows hosts only.',
      'feature.recycleBin': 'Session recycle bin',
      'feature.recycleBin.desc': 'Delete a conversation into a recycle bin you can restore from, instead of erasing it outright.',
      'feature.estimates': 'Elapsed time and tokens',
      'feature.estimates.desc': 'Show this task’s elapsed time and token use while it runs, with an estimate from this session’s per-turn average. Sits under the composer.',
      'feature.estimates.moved': '“{theme}” already draws its own reading under the composer, so this one moves up to the conversation header instead of stacking beside it.',
      'feature.mcp': 'MCP server manager',
      'feature.mcp.desc': 'Add, start, stop and troubleshoot external MCP servers from one page, with live connection status and no hand-written YAML.',
    }

    const featureZh = {
      'section.title': 'DSH 万宝箱',
      'panel.title': '功能开关',
      'panel.desc': '选择 DSH 万宝箱 要运行哪些部分。关掉的功能不会挂载，在你重新开启之前不占任何开销。',
      'panel.theme': '正在跟随当前主题：{name} · {scheme}。',
      'panel.foot': '改动立即生效，并按当前 profile 记住。',
      'theme.unknown': '壳层默认',
      'theme.light': '浅色',
      'theme.dark': '深色',
      'feature.directory': '工作区目录切换',
      'feature.directory.desc': '在会话标题栏更换当前任务的工作目录，并把脱离分组（Workspace）的任务认领回去。',
      'feature.openWith': '打开方式与发送到菜单',
      'feature.openWith.desc': '在文件右键菜单里加入「选择其他程序…」和「发送到」。仅 Windows 主机。',
      'feature.recycleBin': '对话回收站',
      'feature.recycleBin.desc': '删除对话时先放进回收站，可恢复，而不是立刻彻底清除。',
      'feature.estimates': '输入框下方的用时与 token',
      'feature.estimates.desc': '运行中显示当前任务的已用时间与 token 消耗，并按本会话每轮平均值给出预估。默认位于输入框下方。',
      'feature.estimates.moved': '「{theme}」已在输入框下方绘制自己的读数，因此这一条改为移到会话标题栏显示，而不是与它并排。',
      'feature.mcp': 'MCP 服务器管理器',
      'feature.mcp.desc': '在一个页面里添加、启停与排障外部 MCP 服务器，实时显示连接状态，免手写 YAML。',
    }

    const styleSheet = `
  /* Matches the shipped settings sections: a 760px reading column, an 18px
     section heading, and rows on a 16px cell rhythm with a hairline separator.
     Without the width cap the panel stretches across the whole settings frame
     and leaves a dead gap between each label and its switch. */
  .dse-summary{color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:20px}
  .dse-panel{display:flex;flex-direction:column;width:100%;max-width:760px;
    color:var(--dsw-alias-label-primary)}
  .dse-panel-head{margin:0;font-size:18px;font-weight:600;line-height:26px}
  .dse-panel-desc{margin:4px 0 0;font-size:13px;line-height:20px;
    color:var(--dsw-alias-label-tertiary)}
  .dse-panel-theme{margin:6px 0 0;font-size:12px;line-height:18px;
    color:var(--dsw-alias-label-tertiary)}
  .dse-rows{display:flex;flex-direction:column;margin-top:8px}
  .dse-row{display:flex;align-items:center;gap:8px;padding:16px 0;
    border-bottom:.5px solid var(--dsw-alias-border-l2)}
  .dse-rows .dse-row:last-child{border-bottom:none}
  .dse-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;padding-right:48px}
  .dse-row-title{font-size:14px;font-weight:400;line-height:22px}
  .dse-row-desc{font-size:12px;font-weight:400;line-height:18px;
    color:var(--dsw-alias-label-tertiary)}
  .dse-panel-foot{margin:0;padding-top:4px;font-size:13px;line-height:20px;
    color:var(--dsw-alias-label-tertiary)}
  /* Switch pill sized against the row's 22px title line so it reads as one
     control, not as a floating ball at the far edge of the page. */
  .dse-switch{flex:none;position:relative;box-sizing:border-box;width:40px;height:24px;padding:0;
    border:none;border-radius:999px;cursor:pointer;
    background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2));
    transition:background-color .15s ease}
  .dse-switch::after{content:'';position:absolute;inset:0;border-radius:inherit;
    border:.5px solid var(--dsw-alias-border-l3);pointer-events:none}
  .dse-switch[data-state=on]{background:var(--dsw-alias-brand-primary)}
  .dse-switch[data-state=on]::after{border-color:transparent}
  .dse-switch:disabled{cursor:not-allowed;opacity:.45}
  .dse-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
  .dse-knob{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;
    background:var(--dsw-alias-bg-base);box-shadow:0 1px 2px rgba(0,0,0,.25);
    transition:transform .15s ease}
  .dse-switch[data-state=on] .dse-knob{transform:translateX(16px)}
  /* Narrow settings panel: let the label keep its width and drop the wide
     gutter the host uses to keep steppers off the text. */
  @media (max-width: 767px) {
    .dse-row-text{padding-right:16px}
  }
`

    return {
      inject: ["contextMenus","locale","sessions","slots","uiWorkspace"],
      apply(ctx) {
        const React = require('react')
        const h = React.createElement
        // The dynamic Client half's React is restricted; take only the hooks the
        // inspector advertises so a missing one cannot blank the section.
        const useState = React.useState
        const useEffect = React.useEffect
        const NS = 'dshOnebox'
        const t = ctx.locale.bind(NS)

        ctx.effect(() => ctx.locale.register(NS, { en: featureEn, zh: featureZh }), 'dsh-onebox-switch-dictionaries')
        ctx.effect(() => {
          const el = document.createElement('style')
          el.id = 'dse-styles'
          el.textContent = styleSheet
          document.head.appendChild(el)
          return () => {
            if (el.parentNode) el.parentNode.removeChild(el)
          }
        }, 'dsh-onebox-switch-styles')

        const store = createFeatureStore(ctx)
        void store.load()

        // Each unit already registers through ctx.effect / ctx.slots. Handing it
        // a recording scope is what makes its registration undoable, so the unit
        // itself stays byte-for-byte the plugin it came from.
        const mounted = new Map()
        const mount = (id, unit) => {
          if (mounted.has(id)) return
          const { scope, dispose } = createUnitScope(ctx)
          mounted.set(id, dispose)
          try {
            unit.apply(scope)
          } catch (error) {
            console.error(`[dsh-onebox] ${id} did not mount`, error)
            mounted.delete(id)
            dispose()
          }
        }

        const unmount = (id) => {
          const dispose = mounted.get(id)
          if (dispose === undefined) return
          mounted.delete(id)
          dispose()
        }

        const units = {
          directory: cwdSwitcher,
          openWith: openWith,
          recycleBin: recycleBin,
          mcp: mcpManager,
        }

        /**
         * The composer reading is the one unit whose slot depends on the skin.
         *
         * Its source registers into `conversation.composer.dock`. When a skin
         * already writes its own statistics there, the reading is mounted on a
         * façade whose `slots.inject` redirects that single slot to the
         * conversation header — a move, not a removal, so the feature the user
         * asked for keeps working and never duplicates the skin's numbers.
         */
        let estimatePlacement = null
        const mountEstimates = (placement) => {
          if (mounted.has('estimates') && estimatePlacement === placement.slot) return
          unmount('estimates')
          const { scope, dispose } = createUnitScope(ctx)
          mounted.set('estimates', dispose)
          estimatePlacement = placement.slot
          const unitScope = placement.moved ? redirectSlot(scope, SLOT_COMPOSER_DOCK, placement.slot) : scope
          try {
            taskEstimate.apply(unitScope)
          } catch (error) {
            console.error('[dsh-onebox] estimates did not mount', error)
            unmount('estimates')
          }
        }

        // Reconcile the mounted set with the stored choice.
        const sync = () => {
          const snapshot = store.snapshot()
          for (const id of Object.keys(units)) {
            if (snapshot.features[id] === true) mount(id, units[id])
            else unmount(id)
          }
          const placement = snapshot.placement('estimates')
          if (snapshot.features.estimates === true) mountEstimates(placement)
          else unmount('estimates')
        }

        sync()

        // A theme change can flip whether the composer reading is allowed.
        ctx.effect(() => store.subscribe(sync), 'dsh-onebox-switch-sync')
        ctx.effect(
          () =>
            ctx.on('theme/change', () => {
              store.refreshSkin()
            }),
          'dsh-onebox-theme-watch',
        )

        const FeaturesPanel = createFeaturesPanel({
          h,
          useState,
          useEffect,
          store,
          en: featureEn,
          zh: featureZh,
        })

        // The user asked for the switches in two places: the bundle page in
        // Plugins, and a section in Settings. One component serves both.
        ctx.effect(
          () =>
            ctx.slots.inject('plugins.bundle.config', () =>
              ctx.slots.register({ name: 'plugins.bundle.config', key: 'dsh-onebox' }, FeaturesPanel),
            ),
          'dsh-onebox-switch-bundle-page',
        )

        ctx.effect(
          () =>
            ctx.slots.inject('settings.section', () =>
              ctx.slots.register(
                { name: 'settings.section', id: 'dsh-onebox', order: 60, label: () => t('section.title') },
                FeaturesPanel,
              ),
            ),
          'dsh-onebox-switch-settings-page',
        )
      },
    }
  },
})
