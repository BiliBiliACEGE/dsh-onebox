# DSH OneBox

**English** · [简体中文](README.zh.md)

**One DeepSeek Harness plugin, five enhancements, one switch each.**

Install it once, then in **Settings → DSH OneBox** turn on the features you
need. A switched-off feature is never mounted, so it costs nothing.

| Feature | Where you use it | What it solves |
|---|---|---|
| **Workspace directory switcher** | Conversation header + sidebar panel | Change a task's working directory inside the same window instead of opening another one. When the recorded directory has moved or been deleted, a dialog explains why, and tasks that fell out of their Workspace group can be claimed back with one click. |
| **Open-with & Send-to** | File right-click menu | Add an "open with" program for a file extension, or send a file straight to a Send-to target. Changes are undoable and never touch the registry by hand (Windows only). |
| **Session recycle bin** | Sidebar panel + delete button on each conversation row | Deleting moves a conversation into a recycle bin you can restore from; only emptying the bin erases it for good. |
| **Task cost estimate** | Under the composer | Shows elapsed time and token use for the running task, plus an estimate based on this session's per-turn average. |
| **MCP server manager** | Left sidebar | Add, enable, disable and troubleshoot external MCP servers from one page, with live connection status and tool lists — no hand-written YAML. |

![The OneBox switches next to the recycle bin and unassigned-task entries in the sidebar](assets/screenshots/screenshot-3-switches.png)

## Why one plugin

These five used to be five separate plugins, each registering its own routes,
styles and locale namespace. Merged into one bundle you get:

- **One switch page.** Keep two features, turn the other three off — no need
  to uninstall five packages and remember which ones were installed.
- **One install.** A single `install_bundle` adds one row to the profile.
- **Theme and language follow automatically.** Panels read the active theme
  and colour scheme and use theme tokens throughout; all copy switches with
  the global language (English / 中文).

![The main window, with the recycle bin and unassigned-task entries in the sidebar](assets/screenshots/screenshot-1-main.png)

![The recycle bin, where deleted conversations wait until the bin is emptied](assets/screenshots/screenshot-2-recycle-bin.png)

## Install

Point DSH at this directory as a bundle (the directory name is the package
name `dsh-onebox`):

```
Plugins → Add plugin → select this directory
```

or, in a session, ask the agent to call `plugin_manager` with
`install_bundle` targeting this directory's absolute path, then `set_plugin`
to enable it.

After installing, **disable** the standalone packages these features came
from — `@local/cwd-switcher`, `@local/open-with-manager`,
`@local/session-recycle-bin`, `@local/task-estimate`, `dsh-mcp-manager` —
otherwise identically-named slots render twice.

## Where the switches live

`<profile>/plugin-data/dsh-onebox/features.json`, recorded per profile and
kept across upgrades:

```json
{
  "features": { "directory": true, "openWith": true, "recycleBin": true, "estimates": true, "mcp": true },
  "theme": "light"
}
```

A missing or corrupt file falls back to all-on, so the plugin never dead-locks.

## Theme adaptation

Panels hard-code no colours; everything uses theme tokens, so light/dark
switching follows automatically. The switch page also **reports the theme it
is currently following** (e.g. "Following the current theme: Claude Style ·
dark"), read from:

1. the `theme` service (when the dynamic client half can reach it);
2. markers the shell writes on the DOM — `<html data-ds-theme-source>` is the
   preference, `<body data-ds-dark-theme>` is the resolved light/dark.

One special case: skins like **Claude Code Style** draw their own context
usage and timing readout under the composer. In that case the task estimate
is **not disabled** but moved to the conversation header, so there are never
two competing readouts side by side. Detection uses two independent signals
(the theme id and a property the skin declares on `<body>`); either one
matching is enough, and it re-mounts automatically when the theme changes.

## MCP server management

This is the fifth unit and the only one that depends on host services:

- the host half needs `tools` (it registers the `mcp_manager` and
  `mcp_bridge_call` agent tools) and `profileContext` (it writes the
  profile's patch block);
- the page talks to `/api/mcp-manager/*`.

The page opens from its own entry in the left sidebar, next to the recycle
bin and the unassigned-task panel. It also registers as a settings section,
so a host that still has a Settings page shows it there too.

The merged plugin has a single `apply()`, so it cannot declare a separate
inject list per unit. The dependency check therefore lives inside `apply()`:
when a service is missing, that unit is skipped with a warning in the log and
the other four keep working.

### One adaptation worth knowing about

The MCP unit originally registered its API as a `webServer` prefix
`/api/mcp-manager`. In the shipped host composition, **the `/api` prefix
itself belongs to the `connection` service**, which matches routes by exact
pathname and answers with the Fetch `Request`/`Response` pair. A web-server
prefix longer than `/api` is therefore never matched — the page just saw
HTTP 404.

So the merged bundle adds an adapter (`src-onebox/host-mcp-api.js` in the
build sources): it bridges the unit's Node-style handler
(`handle(req, res)`, answering through `sendJson`'s `writeHead`/`end`) onto
the `connection` channel's Fetch contract, registering each path with the
method the page actually uses. The unit's own source is unchanged — only
how its handler is reached.

Server data still lives in `<profile>/.mcp-manager/servers.json` and the
managed blocks it generated in the profile patch are untouched, so existing
MCP servers survive.

## Layout

```
dsh-onebox/
├─ package.json          # manifest: dsh.bundle → patch, dsh.client declares the web half
├─ cordis.patch.yml      # inserts the single dsh-onebox row
├─ index.js              # host half: four units (directory / open-with / recycle bin / MCP) + switch routes
├─ client.js             # web half: five units + the switch UI
├─ powershell.js         # PowerShell carrier used by the open-with unit
├─ locale/{en,zh}.json   # plugin title, description and detail-page declaration
├─ docs/                 # detail-page artwork (incl. localized variants)
└─ icon.svg
```

The merge is **verbatim**, not a rewrite: every unit keeps its original
function bodies, route paths, slot keys and locale namespaces, so behaviour
is unchanged. On the host side each unit is an `(() => { … return { apply } })()`
closure so identically-named helpers (`createHandler`, `fail`, `ok`) don't
clash; on the web side each unit is an IIFE inside the factory, each keeping
its own React destructuring.

## How "real unmount" works

Cordis' public `Context` has no "destroy this unit" entry point. So each unit
receives a **recording scope**: it calls `ctx.effect` / `ctx.slots.register`
as usual, those calls are recorded, and switching the feature off disposes
them in reverse order. No unit source was changed to make it switchable.

Two gotchas worth knowing if you touch this area:

1. **The dynamic client half's React is restricted** — only `createElement` /
   `useState` / `useEffect` are guaranteed. Using `useSyncExternalStore`
   makes the whole settings page render blank (the nav item stays, the pane
   is empty).
2. **Don't write properties onto the scope through a Proxy.**
   `scope.__dispose = fn` gets forwarded by the set trap onto the shared
   `ctx`, the four units' handles overwrite each other and only the last one
   survives.

## Known limitations

- **MCP server manager** needs the host to provide `tools` and
  `profileContext`; if either is absent the unit is skipped with a warning
  and the other four features are unaffected.
- **Open-with** relies on Windows file associations
  (`HKCU\Software\Classes\Applications\<exe>`); on non-Windows hosts its host
  routes are not registered.
- MCP data still lives in `<profile>/.mcp-manager/servers.json`; open-with
  associations live in `plugin-data/open-with-manager/`.
- When the active theme draws its own readout, the task-estimate strip moves
  to the conversation header; with limited space there it may collapse into
  the overflow menu.

## License

MIT
