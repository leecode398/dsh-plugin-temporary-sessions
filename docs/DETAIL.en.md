# Temporary sessions

This plugin makes **Temporary sessions** a native group in the DSH Workspace list. It adds no top-level navigation entry and draws no separate session browser: the group row, expand state, session rows, and every interaction belong to the built-in Workspace browser.

## How to use it

1. Open the Workspaces area in the DSH left sidebar. A group titled **临时会话** (Temporary sessions) appears at the top.
2. Hover over the **临时会话** row and select its `+` action. DSH opens a blank temporary conversation immediately, exactly as it does for a normal project, with the message composer ready.
3. Send the first message. The conversation then appears under **临时会话** and supports models, tools, stop, queue, rename, archive, and the other normal session actions.
4. Selecting `+` again in the same group reuses a blank draft according to the built-in Workspace rules and creates another conversation only after the previous one has content.
5. The global **New Session** action also follows the built-in current-or-recent Workspace rules. While a temporary conversation is active, it stays in the temporary group and reuses or creates its blank session there.
6. Collapse and expand, search, pin, archive, restore, rename, drag ordering, fork, and Workspace deletion all behave like an ordinary Workspace.

## How it works

- On activation, the Host prepares `<DSH_HOME>/tmp/temporary-chat` and registers that directory through the DSH `workspaceRegistry` with the initial title `临时会话`.
- The Workspace registry prepends newly created Workspaces. Later ordering is controlled by the native drag-and-drop order; the plugin never moves it again.
- The plugin first resolves the directory to an existing Workspace. An existing registration is reused, so reloads and disable/enable cycles do not create duplicates or overwrite a user-selected title or order.
- Session creation, blank reuse, first-message input, and permission checks all use the official DSH Workspace and Session APIs. The plugin ships no custom composer, HTTP route, message proxy, or second session database.
- Conversations use the shared scratch directory as `cwd` and belong to the **临时会话** Workspace. They are ordinary DSH sessions, so titles, archiving, search, and session files work normally.

## Name, title, and deletion

- The directory uses the ASCII name `temporary-chat`; its initial display title is `临时会话`. The title lives in the Workspace record and does not follow browser language. Rename it with the native Workspace menu; later plugin activations preserve that choice.
- Deleting the group uses native Workspace deletion: the directory, session logs, and files are kept, and its conversations move to **Ungrouped**.
- After the group is deleted, the next plugin activation, reload, or restart registers the same directory again. DSH's existing rule for removing and re-adding the same directory applies: the new registration starts with an empty account. Older conversations remain under **Ungrouped**, where they can still be opened or handled through your normal session-management flow.
- Disabling or uninstalling the plugin does not delete an existing Workspace registration. Use the native Workspace menu to remove the group.

## Shared scratch directory

Every conversation in the temporary group shares `<DSH_HOME>/tmp/temporary-chat`. As with different sessions in one project, they can see files created by one another in that directory. Version `0.1.0` gave each temporary session a private subdirectory; sharing the root is the tradeoff for reusing the complete native Workspace interaction.

The new version uses the separate `temporary-chat` directory, so the `temporary-sessions/<sessionId>` folders from `0.1.0` do not appear in the new group's file tree.

## Upgrading from 0.1.0

- Existing `0.1.0` conversations stay where they are and remain available under the built-in **Ungrouped** section. DSH records an immutable `cwd` when a Session is created; this upgrade does not copy conversations, rewrite history, or bulk-migrate user data.
- The old top-level **Temporary sessions** entry, dedicated manager page, and `/api/temporary-sessions/*` routes are removed with the new client and Host code.
- The plugin-manager entry keeps its icon, bilingual metadata, and this document. The package is now Host-only and uses no browser runtime.
- The old scratch root and its subdirectories are kept as-is. Use existing session or file management tools when you want to reclaim that storage.

## Permissions and failure handling

- Temporary conversations use DSH's normal Workspace and Session permissions. What another client may create, archive, or rename is decided by DSH.
- If the scratch directory or Workspace registration fails, plugin activation fails and the Plugins page reports the diagnostic. Fix the storage or permission issue and reload the plugin to retry.
- If the directory was already registered as an ordinary Workspace by the user, the plugin reuses that record without renaming it or changing its position.
