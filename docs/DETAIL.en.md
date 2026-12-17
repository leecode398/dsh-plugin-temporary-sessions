# Temporary sessions

This plugin makes **Temporary sessions** a native group in the DSH Workspace list. It adds no top-level navigation entry and draws no separate session browser: the group row, expand state, session rows, and session operations belong to the built-in Workspace browser.

- Since `0.4.0`, the **临时会话** group is **always pinned to the top of the Workspace list**. A newly created Workspace cannot push it down, and dragging it away does not stick.
- Since `0.3.0`, every **newly created** temporary session also gets its own working directory, so separate sessions no longer share one folder.

## How to use it

1. Open the Workspaces area in the DSH left sidebar. **临时会话** is always the first row.
2. Hover over the **临时会话** row and select its `+` action. DSH opens a blank temporary conversation immediately, exactly as it does for a normal project, with the message composer ready.
3. That new conversation is already bound to its own directory. Send the first message; it then appears under **临时会话** and supports models, tools, stop, queue, rename, archive, fork, and the other normal session actions.
4. Selecting `+` again in the same group reuses a blank draft according to the built-in Workspace rules and creates another conversation only after the previous one has content. Each newly created conversation receives another fresh directory.
5. The global **New Session** action also follows the built-in current-or-recent Workspace rules. Whenever it lands in the temporary group, the new conversation receives its own directory too.
6. Rename, collapse/expand, pin/archive/restore/fork individual sessions, and delete the group exactly as with any Workspace. Dragging other Workspaces works normally; the temporary group's own position is maintained by the sticky-top policy below.

## Always at the top (0.4.0)

- **On activation and reload**: after registering or reusing the temporary Workspace, the plugin immediately reads the authoritative order from `ctx.workspaceRegistry.list()`. If the temporary Workspace is not first, it calls `ctx.workspaceRegistry.insertBefore(temporaryWorkspaceId, currentFirstId)` to place it before the current leader. If it is already first, nothing is written; if the registration was deleted, it is not recreated by the ordering logic.
- **While running**: the Workspace registry stores its display order (`workspaceIds`) in the global singleton of the `workspace` storage domain. Every durable order change (creating a Workspace prepends it, deleting a Workspace, a drag calling `insertBefore`, and so on) makes DSH emit `domain/changed`. The plugin listens for global writes with `domain === 'workspace' && table === '' && operation === 'put'` and schedules an order correction.
- **When a new Workspace is created**: DSH's built-in rule prepends it, so it briefly sits above the temporary group. Once that write is announced, the plugin moves the temporary Workspace back to position one; the newcomer becomes second and every other Workspace keeps its relative order.
- **When the temporary group is dragged**: the native drag persists a new order, and the plugin moves the group back to first place. Dragging other Workspaces among themselves is unaffected. This is intentional sticky-top behavior, not a broken drag.
- **Coalescing and idempotence**: multiple order notifications in a short burst are counted and coalesced into one asynchronous drain. The corrective write itself also produces a notification, but the next pass sees the group is already first, returns without writing, and the loop ends. There is no write storm or hot retry loop.
- **Why the drain waits**: `domain/changed` is emitted synchronously after the storage domain commits but before the Workspace registry publishes its new in-memory order. The drain waits one event-loop turn (`setImmediate`) before calling `list()`, so it reads the committed order rather than stale state.
- **All clients stay in sync**: moving the group uses the public `workspaceRegistry.insertBefore` and DSH's own persistence and `WorkspaceFeed`; clients receive the native `order` frames. The plugin writes no storage files directly, injects no client script, and keeps no second copy of the order.
- **A very short intermediate frame**: DSH commits its own write first (the new Workspace or drag), and the plugin corrects it afterwards. The native list may therefore render a non-pinned order for a very brief moment before the group returns to the first row on the next frame.
- **Failure handling**: if the first pin write fails during activation, plugin activation fails with a diagnostic instead of claiming success while unpinned. If a runtime correction write fails, the Host logs one warning (`[temporary-sessions] failed to keep the temporary Workspace at the top: ...`) without a hot retry loop; the next Workspace change or a reload tries again.
- **Deleting the group**: the native Workspace menu can still delete **临时会话**. The running plugin does not immediately recreate it; later order notifications find no matching id and return quietly. The next enable/reload/restart registers it again and pins it to the top.
- **Unloading**: the `ctx.effect` cleanup stops scheduling and awaits any in-flight drain; after unload, the plugin no longer corrects the order.

## Where each session's files live

- **Workspace registration directory**: `<DSH_HOME>/tmp/temporary-chat`. It remains the group identity and the compatibility root; activation still ensures it exists and is registered as the **临时会话** Workspace.
- **Per-session working directory**: `<DSH_HOME>/tmp/temporary-chat-sessions/<sessionId>`, for example `session-123e4567-e89b-12d3-a456-426614174000`. Ordinary Session IDs are used verbatim as the folder name. Any unusual ID that contains unsafe characters, path separators, or does not match the `session-...` form is replaced by `session-<sha256>`, so it always maps to exactly one safe path component.
- The per-session folders live **outside** the shared root as siblings, not children. Legacy sessions working in the shared root therefore do not see new sessions' files when they list or search their own directory.
- Allocation happens only for a genuinely new Session: the plugin observes the DSH Host `agent/created` event and acts only when `source === 'startup'`. It creates the folder with `mkdir`, then calls `ctx.workingDirectory.set(agent, dir, signal)` before publication completes.
- DSH records a `workspace-root/change` event in that Session's log. From then on relative paths, file tools, shells, terminals, the file panel, workspace change summaries, and `@` file references resolve against that private directory.
- Membership is still decided by the immutable `SessionHeader.cwd`: it continues to name the temporary Workspace root, so the native sidebar keeps the Session in the same **临时会话** group. Only the `workingDirectory` projection and the tools' working directory move.
- This is **cwd isolation**, not an operating-system permission boundary. Each Session's default directory is distinct, so relative paths no longer overwrite another Session's files; a model or tool that is permitted to use absolute paths can still reach elsewhere on disk, under DSH's normal sandbox and permission presets.

## Rules per session kind

| Situation | Private directory allocated? | Behavior |
|---|---|---|
| New Session in **临时会话** (including a new fork child and a `side` conversation) | Yes | Uses its own `<DSH_HOME>/tmp/temporary-chat-sessions/<sessionId>` |
| A blank draft is reused by selecting `+` again | No (keeps its directory) | It is the same Session and keeps the directory it already received |
| Subagent (`origin === 'subagent'`) | No | A subagent belongs to its parent Session and keeps following the parent's directory |
| Ordinary project Session | No | The plugin only acts when `header.cwd` equals the temporary Workspace root |
| Existing Session resumed (`resume`, `clear`, `compact`) | No | Its directory is neither moved nor recreated |
| Legacy temporary Session already in the shared directory | No | It keeps using `<DSH_HOME>/tmp/temporary-chat`; see the upgrade notes below |

- Built-in working-directory changes (for example DSH's own worktree or directory features) remain under DSH's control; this plugin sets the private directory only when a Session is first created.
- If a directory is deleted externally, DSH's native `workingDirectory.ensure` falls back to the original project recorded in the Session's `header.cwd` (here, the shared root). The plugin does not move an existing Session again on resume, so do not delete a directory that a Session still needs; create a new Session when you want fresh isolation.

## How it works

- On activation, the Host prepares `<DSH_HOME>/tmp/temporary-chat` and registers that directory through the DSH `workspaceRegistry` with the initial title `临时会话`.
- The plugin first resolves the directory to an existing Workspace. An existing registration is reused, so reloads and disable/enable cycles do not create duplicates or overwrite a user-selected title; the plugin then immediately moves it to the head of the display order.
- `ctx.on('agent/created', ...)` allocates directories only for newly created temporary Sessions, while `ctx.on('domain/changed', ...)` maintains the Workspace order. Both listeners and the cleanup effect belong to the plugin's own Cordis fiber and are released on unload.
- Session creation, blank reuse, first-message input, and permission checks all use the official DSH Workspace and Session APIs. The plugin ships no custom composer, HTTP route, message proxy, or second session database.
- Both features are minimal extensions over existing native capabilities: order uses `workspaceRegistry.insertBefore`, directories use `workingDirectory.set`. The plugin does not change the Session log format, overwrite `header.cwd`, or edit `workspace.json` directly.

## Name, title, and deletion

- The Workspace registration directory uses `temporary-chat`; the collection of private directories uses `temporary-chat-sessions`; the initial display title is `临时会话`. The title lives in the Workspace record and does not follow browser language. Rename it with the native Workspace menu; the plugin identifies the Workspace by id/path and later activations do not change it back.
- Deleting the group uses native Workspace deletion: the directory, session logs, and files are kept, and its conversations move to **Ungrouped**. The running plugin does not recreate it immediately; the next enable/reload/restart registers the shared root again and pins the new registration to the top. Older conversations remain under **Ungrouped**, where they can still be opened. Their `workspace-root/change` events still point to their original private directories.
- Disabling or uninstalling the plugin does not delete an existing Workspace registration, the shared directory, or any file in a private directory. Use the native Workspace menu to remove the group and your normal file-management flow to clean up files.

## Upgrading from older versions

- From `0.3.0` to `0.4.0`: only the sticky-top ordering policy is added. Existing Workspace registrations, titles, session directories, and old conversations are unchanged; after reload a temporary group that is not first is immediately moved back to first place.
- From `0.2.0` to `0.3.0`/`0.4.0`: existing conversations have no private directory, and `0.2.0` never recorded which conversation produced which file in the shared root. That history cannot be split reliably. The plugin therefore does **not** migrate, copy, or rewrite existing conversations. They keep working in `<DSH_HOME>/tmp/temporary-chat` when resumed, with history and files untouched. The same conservative rule protects the conversation that was already using the shared directory during the upgrade.
- Isolation starts with the first temporary conversation created after the upgrade. Create a new temporary conversation when you want a clean, isolated workspace; copy or move any files you still need from the old conversation into the new directory (`<DSH_HOME>/tmp/temporary-chat-sessions/<sessionId>`).
- `0.2.0` conversations still belong to **临时会话** through their original `header.cwd`. `0.1.0` conversations and logs stay where they are and remain under **Ungrouped**. Old `0.1.0` `tmp/temporary-sessions/<sessionId>` folders are not mixed into the new `temporary-chat-sessions` collection.
- The old `0.1.0` top-level entry, manager page, and `/api/temporary-sessions/*` routes remain removed. The package is still Host-only and keeps its original icon and bilingual metadata.

## Permissions and failure handling

- Temporary conversations use DSH's normal Workspace and Session permissions. What another client may create, archive, or rename is decided by DSH.
- If the shared root, Workspace registration, private directory creation, or `workingDirectory.set` fails, plugin activation or Session creation fails and the Host logs / UI report the diagnostic. Fix the storage or permission issue, then reload the plugin or create the conversation again.
- If the initial pin write fails during activation, it propagates as an activation error. A later runtime correction failure only logs one warning and never blocks sessions or spins; the next order change or a reload retries.
- If the shared root was already registered as an ordinary Workspace by the user, the plugin reuses that record, keeps its title, and then pins it to the top.
