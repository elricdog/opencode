// The floating changelog in the titlebar. Add an entry for every released version, newest first.
export type ChangelogEntry = {
  readonly version: string
  readonly date: string
  readonly notes: readonly string[]
}

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: "1.12.80",
    date: "2026-12-31",
    notes: [
      "Queued prompts wait for the turn to really finish: while a tool call is still pending or running, the queue stays parked instead of delivering into the pause - a Utilities menu checkbox (on by default) controls it per session, and Android sessions inherit the behavior",
    ],
  },
  {
    version: "1.12.79",
    date: "2026-12-30",
    notes: [
      "Android’s New Project action creates a folder on the paired server and selects it without creating a session or initializing Git",
    ],
  },
  {
    version: "1.12.78",
    date: "2026-12-29",
    notes: [
      "Stress Test settings now persist per server, and each slot and cycle uses an isolated context and cache affinity for more accurate prefill measurements",
    ],
  },
  {
    version: "1.12.77",
    date: "2026-12-29",
    notes: [
      "Settings now includes a Stress Test page for concurrent provider and model requests, live latency and throughput metrics, cancellation, and recent results",
    ],
  },
  {
    version: "1.12.76",
    date: "2026-12-25",
    notes: ["A dot per sent prompt runs down the right edge of the session: hover a dot to preview the prompt and click it to jump to it"],
  },
  {
    version: "1.12.75",
    date: "2026-12-25",
    notes: [
      "A queued prompt's info button now also shows the agent (Build or Planning) that was selected when it was queued, alongside its model and reasoning",
    ],
  },
  {
    version: "1.12.74",
    date: "2026-12-23",
    notes: ["A menu item whose label carries a description line grows to fit it, so the Ungroup hint no longer overlaps the item below it"],
  },
  {
    version: "1.12.73",
    date: "2026-12-23",
    notes: ["The Statistics button sits in the sidebar footer's version row, beside the copy-version action, instead of on a line below it"],
  },
  {
    version: "1.12.72",
    date: "2026-12-23",
    notes: ["The Statistics button in the sidebar footer now draws its bar-chart icon instead of printing the plugin's icon name as text"],
  },
  {
    version: "1.12.71",
    date: "2026-12-23",
    notes: ["A Statistics button beside the version pill and a side-panel entry open the ServerIA statistics page in the integrated browser, following the session's custom OpenAI endpoint"],
  },
  {
    version: "1.12.70",
    date: "2026-12-23",
    notes: [
      "Background subagents keep their in-app browser for real: a child enumerated from its root's family was marked absent from the window's tab list and suspended as unlisted, so its attachment never registered until someone opened it; the root's open tab now keeps it listed while it runs",
    ],
  },
  {
    version: "1.12.69",
    date: "2026-12-23",
    notes: [
      "The saved prompts dropdown grows a tree of submenus past ten prompts - root entries stay at the first level and folders open as submenus down their structure - and the manager gains up and down ordering for prompts within a folder and for folders within their parent",
    ],
  },
  {
    version: "1.12.68",
    date: "2026-12-23",
    notes: [
      "Settings › Experimental gains Remote debug, on by default: a read-only endpoint on the local network serves this instance's info, log tails and recent errors at a configurable port, and the remote_debug tool lets a session on another machine fetch them to help debug it",
    ],
  },
  {
    version: "1.12.67",
    date: "2026-12-23",
    notes: [
      "Browser auto-attach says why it did not attach: a window whose subagent sessions never gain a browser leaves the blocking gate in its renderer log instead of failing silently",
      "The browser model chunk retries itself up to three times with a short backoff before the panel asks for a retry, so a load that lost a race with an update heals on its own",
    ],
  },
  {
    version: "1.12.66",
    date: "2026-12-23",
    notes: [
      "A Saved prompts button beside Utilities opens the prompt library: entries insert their text into the composer at the caret, grouped under their folder path, and Prompts Manager… manages folders and prompts with create, rename, delete and move",
    ],
  },
  {
    version: "1.12.65",
    date: "2026-12-23",
    notes: [
      "Browser attachments for parallel subagents no longer contend: each session's auto-attach starts staggered and its retries wait a per-session offset, so four agents attaching at once land instead of retrying in lockstep",
      "The browser skill matches the runtime: every wait takes a tabID (plain pauses included) and screenshot documents its png format; webp, which only some capture paths honoured, is gone",
    ],
  },
  {
    version: "1.12.64",
    date: "2026-12-23",
    notes: [
      "The in-app browser attaches to running subagent sessions on its own, so parallel agents can open tabs and read console and network without anyone opening their session; a not-attached error now says to wait a few seconds and retry",
    ],
  },
  {
    version: "1.12.63",
    date: "2026-12-23",
    notes: [
      "General subagents can use the in-app browser from their first step: the browser tools and skill load without a permission rejection, so parallel agents no longer have to launch their own Edge or Chrome instances",
    ],
  },
  {
    version: "1.12.62",
    date: "2026-12-23",
    notes: [
      "The Windows app menu offers Open JSON Config Location right below Settings, opening the folder that holds opencode.jsonc in the system file manager",
    ],
  },
  {
    version: "1.12.61",
    date: "2026-12-21",
    notes: [
      "The ServerIA document image proxy carries the machine name in its User-Agent too, like every other ServerIA call",
    ],
  },
  {
    version: "1.12.60",
    date: "2026-12-21",
    notes: [
      "Requests to the ServerIA server carry the machine name in their User-Agent — web search, docs, mail, repository and bug-report calls, and inference when its provider points at ServerIA — so the server can attribute them to a computer",
    ],
  },
  {
    version: "1.12.59",
    date: "2026-12-21",
    notes: [
      "Custom row layouts gain two items: Context, a ring with the session's current context usage against its window, and Model, the last model used with its reasoning variant",
    ],
  },
  {
    version: "1.12.58",
    date: "2026-12-21",
    notes: [
      "The chat's scrollbar thumb draws twice as thick, so it is easier to see and grab while reading a session",
    ],
  },
  {
    version: "1.12.57",
    date: "2026-12-21",
    notes: [
      "The ServerIA API key saved in Settings never reached the background service - the desktop watched a storage namespace that does not exist, so the key file was never written and bug reports failed with a missing-key error on every machine; the sync now watches the namespace settings live in and creates the config directory before the first write",
    ],
  },
  {
    version: "1.12.56",
    date: "2026-12-21",
    notes: [
      "The Windows app menu gains Exit at its root: a confirmation asks before the app quits and the background server comes down with it, whatever the keep-running setting says",
    ],
  },
  {
    version: "1.12.55",
    date: "2026-12-20",
    notes: [
      "The session's Active tools dialog now matches Settings > Tools with aligned header controls, a visible scrollbar, consistent margins, tool descriptions and details, and readable layouts in narrow windows",
    ],
  },
  {
    version: "1.12.54",
    date: "2026-12-20",
    notes: [
      "Session and project menus offer Open folder… on desktop to open the session's working directory or the project's checkout in the file manager, and the row menu groups its items: read, organize, share, information, edit",
    ],
  },
  {
    version: "1.12.53",
    date: "2026-12-20",
    notes: [
      "Session rows offer Move to project…: the session changes project without copying its files, with a searchable project picker that leaves the current project out",
    ],
  },
  {
    version: "1.12.52",
    date: "2026-12-19",
    notes: [
      "The bugs report panel stacks its author and email fields and fills the description field to the panel width, so long localized placeholders are never clipped",
      "The new session dialog's name and search fields fill their columns instead of the 280px default, and its project and group search placeholders are translated to Catalan and Spanish",
      "The changelog popover cannot overflow narrow windows, the navigation drag ghost and session info panes carry the floating-overlay and scrollable markers, and tool state chips show the full label on hover",
    ],
  },
  {
    version: "1.12.51",
    date: "2026-12-19",
    notes: ["Deleting a prompt only refuses while its session is actually executing, so a stale busy marker no longer fails the request"],
  },
  {
    version: "1.12.50",
    date: "2026-12-19",
    notes: ["The prompt menu can delete a prompt and its whole turn from the history and the model's context, behind a confirmation"],
  },
  {
    version: "1.12.49",
    date: "2026-12-19",
    notes: [
      "The app starts again: the deep-link router reads the tab-group contexts inside their providers",
      "The error screen offers software@smi2000.net by mail instead of the Discord link",
    ],
  },
  {
    version: "1.12.48",
    date: "2026-12-19",
    notes: [
      "The Explorer menu's new-session option opens its dialog at the folder clicked, also when the app is already open with a session in front",
    ],
  },
  {
    version: "1.12.47",
    date: "2026-12-18",
    notes: [
      "Windows draws every surface with the system's subpixel ClearType text; macOS keeps its grayscale smoothing",
    ],
  },
  {
    version: "1.12.46",
    date: "2026-12-18",
    notes: [
      "User prompts carry quick copy, fork and undo icons at the bubble's end, next to the menu chevron",
    ],
  },
  {
    version: "1.12.45",
    date: "2026-12-18",
    notes: [
      "The New session dialog grows wider and taller with the project and group lists side by side, each with its own search field, so no control hides below the fold",
      "Group color dots show their real color, and adding a project keeps the dialog open with the new project selected",
    ],
  },
  {
    version: "1.12.44",
    date: "2026-12-18",
    notes: [
      "The version pill at the bottom of the session list carries a copy-version button, the hamburger menu sizes to its longest label instead of clipping it, and the titlebar news blink pulses the icon gold so it reads on any theme",
    ],
  },
  {
    version: "1.12.43",
    date: "2026-12-18",
    notes: [
      "The bugs panel retry button reloads the current page; before it passed the click event as the page number and the server rejected the resulting offset",
    ],
  },
  {
    version: "1.12.42",
    date: "2026-12-18",
    notes: [
      "The bugs panel talks to this machine's own service even when a remote connection heads the server list, and a missing-key error now names the settings row and the key file it looked in",
    ],
  },
  {
    version: "1.12.41",
    date: "2026-12-18",
    notes: [
      "The titlebar changelog icon blinks while the app carries entries this instance has not opened yet, the same way the bugs icon blinks for unseen shared-list changes",
    ],
  },
  {
    version: "1.12.40",
    date: "2026-12-18",
    notes: [
      "The titlebar bugs icon blinks while the shared list holds changes from other instances - new posts, marks, edits or deletes - and stops when the panel is opened and the list loads",
    ],
  },
  {
    version: "1.12.39",
    date: "2026-12-17",
    notes: [
      "Editing a queued message carries the composer's model and reasoning onto it, and a queued prompt runs with the model and reasoning it was admitted with",
      "Each queued message shows an info mark whose tooltip names its model and reasoning",
    ],
  },
  {
    version: "1.12.38",
    date: "2026-12-17",
    notes: [
      "The message queue gains a pause: a general pause and a per-message pause that park the queue at its head until resumed",
      "Editing a queued message parks the queue while the editor is open, so a finishing turn does not deliver behind it",
    ],
  },
  {
    version: "1.12.37",
    date: "2026-12-17",
    notes: [
      "The bugs report login, delete and edit dialogs keep the same 16px margins as every other dialog in the app",
    ],
  },
  {
    version: "1.12.36",
    date: "2026-12-17",
    notes: [
      "Moderators can edit report text, edits and deletes email the project inbox and the author, posters can leave an email for status notifications, and the list paginates so the panel never outgrows the screen",
    ],
  },
  {
    version: "1.12.35",
    date: "2026-12-17",
    notes: [
      "The bugs panel header's refresh control draws the refresh icon instead of its name as text",
    ],
  },
  {
    version: "1.12.34",
    date: "2026-12-17",
    notes: [
      "Reverting a message no longer fails at 60 seconds: the revert stage gets a minutes-long response budget and a trivial revert skips its second snapshot capture",
      "Error toasts carry a copy button for their cause",
    ],
  },
  {
    version: "1.12.33",
    date: "2026-12-17",
    notes: [
      "Reverting a message waits up to two minutes so a cold snapshot capture on a large project can finish instead of failing at 30 seconds",
    ],
  },
  {
    version: "1.12.32",
    date: "2026-12-17",
    notes: [
      "The bugs panel header aligns the refresh button with the Login button and keeps them apart on narrow panels",
    ],
  },
  {
    version: "1.12.31",
    date: "2026-12-17",
    notes: [
      "The bugs report panel survives its own menus and dialogs, the changelog and bugs panels no longer stack on one anchor, and the panel stays on screen in narrow windows",
    ],
  },
  {
    version: "1.12.30",
    date: "2026-12-17",
    notes: [
      "A pinned MCP server that exits during version negotiation reports why its process died - the exit code and the end of its stderr - instead of only that the connection closed",
    ],
  },
  {
    version: "1.12.29",
    date: "2026-12-17",
    notes: [
      "The titlebar gains a Bugs Report button: a floating panel to post a bug or request, read every instance's shared list newest first, and mark or delete entries after the moderation login",
    ],
  },
  {
    version: "1.12.28",
    date: "2026-12-17",
    notes: [
      "The new session dialog is wider and taller, with a proper header, a close button and roomier margins",
    ],
  },
  {
    version: "1.12.27",
    date: "2026-12-17",
    notes: [
      "Bundled MCP servers get a five-minute first-run window so a cold npx/uvx download completes, and the extensions toggle waits it out instead of aborting the connect",
    ],
  },
  {
    version: "1.12.26",
    date: "2026-12-17",
    notes: ["The ServerIA settings row names every tool that uses the key and says the key is entered here by the user"],
  },
  {
    version: "1.12.25",
    date: "2026-12-17",
    notes: ["The new session wordmark reads SMIOpenCode"],
  },
  {
    version: "1.12.24",
    date: "2026-12-17",
    notes: [
      "The Windows app menu keeps Settings, View and Help, with About, Check for updates, the changelog and the version at its root",
      "The sidebar's settings button moves into the app menu",
    ],
  },
  {
    version: "1.12.23",
    date: "2026-12-17",
    notes: ["Complete the Catalan and Spanish translations across the app, the plugin catalogs and the Android strings"],
  },
  {
    version: "1.12.22",
    date: "2026-12-17",
    notes: ["The floating turn diff panel no longer dismisses itself when you press inside it, so it can be dragged, resized and restored"],
  },
  {
    version: "1.12.21",
    date: "2026-12-16",
    notes: [
      "A hovered session row keeps its unread and working marks visible while the action buttons step aside for them",
      "The group and project header menus gain New session, Import session and Import from repository, and the blank-space menu names its target project",
      "The view menu counts the sessions the delete entries would remove, and Ungroup says the sessions stay",
      "The maximized turn diff panel keeps clear of the title bar, and each changed file counts once",
    ],
  },
  {
    version: "1.12.20",
    date: "2026-12-16",
    notes: [
      "The review panel offers turn diffs in sessions without a VCS and labels the working-tree mode after its provider",
    ],
  },
  {
    version: "1.12.19",
    date: "2026-12-16",
    notes: [
      "The turn diff panel opens centered, can be dragged, resized and maximized, and keeps its geometry across opens",
    ],
  },
  {
    version: "1.12.18",
    date: "2026-12-16",
    notes: [
      "Web search defaults to the ServerIA provider when nothing was chosen yet, and the preferences selector shows it as the current pick",
      "A workspace holding both a Subversion and a Git marker now resolves to Subversion",
    ],
  },
  {
    version: "1.12.17",
    date: "2026-12-16",
    notes: [
      "Finished turns end with a summary of their thinking, tools and changed files, and the files badge opens a floating panel to review the diffs",
      "Snapshots no longer require a Git repository, and Subversion working copies get their own VCS provider",
    ],
  },
  {
    version: "1.12.16",
    date: "2026-12-16",
    notes: ["The sidebar action rows reserve room for the header's option icons, so the keybind chip no longer collides with them"],
  },
  {
    version: "1.12.15",
    date: "2026-12-16",
    notes: ["A small sidebar header button collapses or expands every section of the sessions tree at once"],
  },
  {
    version: "1.12.14",
    date: "2026-12-16",
    notes: [
      "Right-clicking a sidebar project header, group header or empty space offers New session, Import session and Import from repository aimed at that spot",
    ],
  },
  {
    version: "1.12.13",
    date: "2026-12-15",
    notes: [
      "Timeline boxes offer their own copy button on hover: thinking text, tool results, markdown tables and quotes",
    ],
  },
  {
    version: "1.12.12",
    date: "2026-12-15",
    notes: [
      "Tabs close in bulk: the tab menu and the sidebar session row menu offer close all tabs, next to the existing close others",
    ],
  },
  {
    version: "1.12.11",
    date: "2026-12-15",
    notes: ["send_email failures name the real cause (missing key, gateway status, decode) in the tool message"],
  },
  {
    version: "1.12.10",
    date: "2026-12-15",
    notes: [
      "send_email names the key file it looked for when no ServerIA key is set, and the desktop keeps that key file current from the settings so a running service always finds the key",
    ],
  },
  {
    version: "1.12.9",
    date: "2026-12-14",
    notes: [
      "The session tools dialog gains a maximize toggle",
      "Repository, mail and docs resolve the ServerIA key from one chain — env or the settings-written file — so a running service picks key changes up without a restart",
      "The settings wheel scrolls inside its columns instead of lifting the screen",
    ],
  },
  {
    version: "1.12.8",
    date: "2026-12-14",
    notes: ["Settings scroll resets and sticky header track the content column scroller instead of the old page scroller"],
  },
  {
    version: "1.12.7",
    date: "2026-12-14",
    notes: [
      "Settings, the session's Active tools, the Information window and the details popover share one tools-and-MCP state row: settings, MCP availability, session override and what the context gets",
    ],
  },
  {
    version: "1.12.6",
    date: "2026-12-14",
    notes: ["In settings, the wheel scrolls only the option panel's content and the sidebar stays beside it"],
  },
  {
    version: "1.12.5",
    date: "2026-12-14",
    notes: [
      "Maximizing the session repository gallery now fills the window, winning over the dialog size CSS",
      "The ServerIA API key set in settings is picked up by the running background service without a restart",
    ],
  },
  {
    version: "1.12.4",
    date: "2026-12-14",
    notes: [
      "The session Information window's Active tools table shows each tool's description and a maximize toggle that fills the window",
    ],
  },
  {
    version: "1.12.3",
    date: "2026-12-14",
    notes: [
      "The composer's arrow-key prompt recall is scope-configurable — this session, group, project or all sessions — and pickable in Utilities",
      "The session repository gallery gains a maximize/restore toggle filling the window with a three-column grid",
    ],
  },
  {
    version: "1.12.2",
    date: "2026-12-14",
    notes: [
      "A running session's sidebar card breathes in its group's color and its working ring takes the same hue, so a working session reads at a glance",
    ],
  },
  {
    version: "1.12.1",
    date: "2026-12-14",
    notes: [
      "A new Roles section in Preferences lists every SMIOpenCode surface as a toggle and saves roles, so a simpler environment can hide the advanced ones",
    ],
  },
  {
    version: "1.12.0",
    date: "2026-12-14",
    notes: ["The 1.12 milestone: the same build as 1.11.37, closing the 1.11 series"],
  },
  {
    version: "1.11.37",
    date: "2026-12-14",
    notes: ["The Settings > Projects list shows each project's path under its name"],
  },
  {
    version: "1.11.36",
    date: "2026-12-14",
    notes: [
      "Settings can be locked behind a password set in Preferences: opening Settings asks for it, with an option to not ask again for 30 minutes",
    ],
  },
  {
    version: "1.11.35",
    date: "2026-12-14",
    notes: [
      "The session Information window gains an Active tools tab: a table of every tool and MCP server with what blocks it (config, session deny, MCP status) and whether it is effective",
    ],
  },
  {
    version: "1.11.34",
    date: "2026-12-14",
    notes: [
      "Settings > Projects gains up and down arrows that set the order the sidebar shows the projects in",
      "The Settings > Groups color pickers show each group's actual color, with a ring on the selected one",
    ],
  },
  {
    version: "1.11.33",
    date: "2026-12-14",
    notes: [
      "Attaching a doc, docx or pdf asks how to handle it: extract the text and images now with ServerIA, or attach the document and let the server extract it when the prompt is sent, which is the default",
      "The file picker reopens in the folder the last load came from",
    ],
  },
  {
    version: "1.11.32",
    date: "2026-12-14",
    notes: ["The Utilities menu gains Notepad, a side panel of per-session markdown annotations with category tabs, autosave into the session, save-to-disk and email"],
  },
  {
    version: "1.11.31",
    date: "2026-12-14",
    notes: ["The session header's options menu gains Information, opening the same floating session info window as the sidebar row menu"],
  },
  {
    version: "1.11.30",
    date: "2026-12-14",
    notes: [
      "The session row menu gains Information, a floating window with everything the client knows about the session: ids, status, server, project, directory, branch, model, agent, times, cost and tokens",
    ],
  },
  {
    version: "1.11.29",
    date: "2026-12-14",
    notes: ["Hovering a Custom row's path shows the whole path in its tooltip, even when the row truncates it"],
  },
  {
    version: "1.11.28",
    date: "2026-12-14",
    notes: ["A Custom row's path item takes the room its line leaves instead of stopping at 45% of the sidebar"],
  },
  {
    version: "1.11.27",
    date: "2026-12-14",
    notes: [
      "Transcript PDF export no longer fails on long sessions: the print pipeline renders the document from a temp file instead of a browser URL, which dies at its length limit",
      "Save dialogs reopen in the folder the last save used, carrying the suggested file name",
    ],
  },
  {
    version: "1.11.26",
    date: "2026-12-14",
    notes: [
      "Right-clicking selected sidebar sessions no longer fails: the bulk export menu reads the session exporter from the shell, which covers every sidebar context menu",
    ],
  },
  {
    version: "1.11.25",
    date: "2026-12-14",
    notes: [
      "The session repository gallery gains Preview and Delete on every card, in a wider dialog",
    ],
  },
  {
    version: "1.11.24",
    date: "2026-12-14",
    notes: [
      "Publish to repository joins every session menu next to Export, and the Home session toolbar gains a Session repository button",
      "The repository gallery is a card grid sorted by date, title, author, project and size; published sessions carry project and size",
    ],
  },
  {
    version: "1.11.23",
    date: "2026-12-14",
    notes: [
      "Settings > General gains an Enhanced prompts defaults section: the app-level defaults each session's Utilities menu starts from, enabled by default",
      "The service port-in-use error names the process holding the port (PID and image name) on Windows, so a stale service can be identified",
    ],
  },
  {
    version: "1.11.22",
    date: "2026-12-14",
    notes: ["The SMIOpenCode Explorer submenu opens: its cascading-menu reference resolves under HKEY_CLASSES_ROOT"],
  },
  {
    version: "1.11.21",
    date: "2026-12-14",
    notes: [
      "The session export and email dialogs gain a proper header with a close button, a footer, and readable switch labels",
    ],
  },
  {
    version: "1.11.20",
    date: "2026-12-14",
    notes: [
      "Sidebar groups reorder by dragging their headers, and a new Groups submenu orders the sessions inside each group by Recent, Manual or Name",
      "The view menu gains Show groups, which lists every session without the group sections, and Delete sessions without a project beside the ungrouped one",
      "A manual group whose sessions the filters hid no longer shows an empty header",
    ],
  },
  {
    version: "1.11.19",
    date: "2026-12-14",
    notes: ["The Explorer context menu items gather under one SMIOpenCode submenu, on folders, folder backgrounds and files"],
  },
  {
    version: "1.11.18",
    date: "2026-12-14",
    notes: ["The Explorer context menu folder items are top-level again: the classic menu cannot nest submenus"],
  },
  {
    version: "1.11.17",
    date: "2026-12-14",
    notes: [
      "The sidebar session row menu gains the export action, just before Archive",
      "The Home group filter can return to all groups and narrow to the sessions no group holds",
      "The session import picker reopens in the last folder an import read from",
    ],
  },
  {
    version: "1.11.16",
    date: "2026-12-14",
    notes: [
      "The Explorer context menu on a file imports it as a session, rejecting what is not an OpenCode session export",
    ],
  },
  {
    version: "1.11.15",
    date: "2026-12-14",
    notes: [
      "The session import picker accepts any file and rejects, with a clear message, what is not an OpenCode session export",
    ],
  },
  {
    version: "1.11.14",
    date: "2026-12-14",
    notes: ["The Prompts only timeline filter shows only the prompts, without the shell, edit and question rows the other presets keep"],
  },
  {
    version: "1.11.13",
    date: "2026-12-14",
    notes: ["The Explorer context menu groups the two folder items under a SMIOpenCode submenu"],
  },
  {
    version: "1.11.12",
    date: "2026-12-14",
    notes: ["The Help menu ends with an entry opening the floating changelog, the same panel as the titlebar button"],
  },
  {
    version: "1.11.11",
    date: "2026-12-14",
    notes: [
      "The enhanced prompts dialog explains what each improvement does and offers a combined run mode that applies every active improvement in a single request",
      "Sending a prompt with enhanced prompts on shows a progress toast per request to the model, so the wait never looks like a hang",
    ],
  },
  {
    version: "1.11.10",
    date: "2026-12-14",
    notes: [
      "The sidebar Select sessions button only appears while the multi-select setting is on, shows a pressed state, and selected rows take an accent tint",
      "The sidebar working ring takes the accent color for a clearly visible contrast against the rows",
    ],
  },
  {
    version: "1.11.9",
    date: "2026-12-14",
    notes: [
      "The Home session list gains an All groups filter beside All projects, narrowing the list to one sidebar group",
      "An Import session button beside New session imports a session transcript JSON file into the current project",
      "The sidebar working ring keeps the base icon color so the activity radar stays legible against the rows",
    ],
  },
  {
    version: "1.11.8",
    date: "2026-12-14",
    notes: [
      "Settings > Models moves Tools just above Extensions, and a new Settings > Groups section renames, recolors, reorders, creates and deletes the sidebar tab groups",
    ],
  },
  {
    version: "1.11.7",
    date: "2026-12-14",
    notes: [
      "The Windows Explorer context menu gains two items for folders: open All Sessions scoped to the project at the folder, and start a new session there",
    ],
  },
  {
    version: "1.11.6",
    date: "2026-12-14",
    notes: [
      "The composer gains a Utilities menu beside the add and dictation buttons",
      "Active tools can be redefined per session, and enhanced prompts fix language, rewrite with session context and translate to English before sending",
    ],
  },
  {
    version: "1.11.5",
    date: "2026-12-14",
    notes: [
      "The sidebar header gains a Select sessions button: in selection mode a plain click picks rows, and the bulk bar offers archive, export and delete",
    ],
  },
  {
    version: "1.11.4",
    date: "2026-12-14",
    notes: [
      "Settings > Experimental gains a Sidebar multi-select row that writes the flag to this computer's config",
    ],
  },
  {
    version: "1.11.3",
    date: "2026-12-14",
    notes: [
      "The MCP extensions toggle in Settings > Extensions now persists: enabled and disabled servers keep their state across restarts",
    ],
  },
  {
    version: "1.11.2",
    date: "2026-12-14",
    notes: [
      "The new-session dialog gains roomier margins, paginated project and group lists, and an inline editor for a new group's name and color",
      "A group picked in the new-session dialog now places the session in that group once it starts",
      "Adding a project from the new-session dialog opens the project edit panel for name, icon, color, permissions and startup script",
    ],
  },
  {
    version: "1.11.1",
    date: "2026-12-14",
    notes: [
      "Settings > Models gains a Default model row: pick the model preselected for new sessions without editing the config file",
    ],
  },
  {
    version: "1.11.0",
    date: "2026-12-14",
    notes: [
      "Creating a session opens a setup dialog with an optional name, project and tab group, defaulting to the group of the selected session",
      "A session repository publishes sessions for other users to find, search and import",
      "The update widget at the bottom of the session list always names the running version; pressing it checks for updates",
      "About and Check for updates sit at the end of the Help menu",
    ],
  },
  {
    version: "1.10.5",
    date: "2026-12-13",
    notes: [
      "Fixed a sidebar TypeError when a draft or session row was removed while its number shortcut hint was showing",
    ],
  },
  {
    version: "1.10.4",
    date: "2026-12-13",
    notes: [
      "Attaching a doc, docx or pdf through the composer sends it to the ServerIA docs API: the prompt receives the extracted text, with its image and table markers, and the extracted images instead of the raw file",
    ],
  },
  {
    version: "1.10.3",
    date: "2026-12-13",
    notes: [
      "MCP server descriptions show in Settings > Extensions for existing installs: legacy flat config entries migrate to the native servers format, keeping each description",
    ],
  },
  {
    version: "1.10.2",
    date: "2026-12-13",
    notes: [
      "Sidebar bulk actions: export the selected sessions one file each, delete every session no group holds, and import several transcripts at once",
    ],
  },
  {
    version: "1.10.1",
    date: "2026-12-13",
    notes: [
      "The Tools settings list refreshes when a plugin registers tools, so a new tool appears without reopening Settings",
    ],
  },
  {
    version: "1.10.0",
    date: "2026-12-13",
    notes: [
      "Bundled MCP servers seed in the native config format, so each keeps its description, disabled state and protocol on a fresh install",
      "Enable all and disable all buttons in Settings > Extensions toggle every MCP server at once",
    ],
  },
  {
    version: "1.9.0",
    date: "2026-12-13",
    notes: [
      "A Tools tab in Settings lists every tool the server registers for sessions, grouped by family, with per-action permission switches and a details dialog showing each tool's full definition",
    ],
  },
  {
    version: "1.8.0",
    date: "2026-12-13",
    notes: [
      "A paired server is labeled by the machine name of the computer it runs on, instead of a name derived from the tunnel URL",
    ],
  },
  {
    version: "1.7.10",
    date: "2026-12-13",
    notes: [
      "Dragging a session shows a floating card under the cursor, outlines every group as a landing zone and rings the one under the pointer",
      "Emailing a session attaches the transcript as markdown or a PDF rendered by the desktop print pipeline",
      "The timeline filter gains a Prompts only preset that shows just the prompts you wrote",
      "mod+alt+ArrowUp and mod+alt+ArrowDown jump between prompts",
    ],
  },
  {
    version: "1.7.9",
    date: "2026-12-13",
    notes: [
      "Dragging a session row onto a group section joins them, with the row and the target section highlighting while dragging",
      "A double click renames a session, a group or a project in place",
    ],
  },
  {
    version: "1.7.8",
    date: "2026-12-13",
    notes: ["The Help menu carries About and a read-only last row with the running version and its build date"],
  },
  {
    version: "1.7.7",
    date: "2026-12-13",
    notes: ["The uninstaller drops the npx execution cache, so a reinstall starts the bundled MCP servers from fresh trees"],
  },
  {
    version: "1.7.6",
    date: "2026-12-13",
    notes: [
      "Timeline filter button in the session header",
      "Correct the bundled Windows-MCP and memory commands",
    ],
  },
  {
    version: "1.7.5",
    date: "2026-12-13",
    notes: ["Windows-MCP joins the bundled development servers: automate Windows files, applications and UI from the agent"],
  },
  {
    version: "1.7.4",
    date: "2026-12-13",
    notes: [
      "Nine development MCP servers ship disabled in Settings > Extensions, each with a description: playwright, chrome-devtools, memory, sequential-thinking, context7, filesystem, everything, shadcn and fetch",
    ],
  },
  {
    version: "1.7.3",
    date: "2026-12-13",
    notes: ["Check for Updates moved into the Help menu, so it no longer takes a trip through Settings"],
  },
  {
    version: "1.7.2",
    date: "2026-12-13",
    notes: ["The settings preferences panel opens without a server context: the web search selector targets the first visible connection"],
  },
  {
    version: "1.7.1",
    date: "2026-12-13",
    notes: [
      "The sidebar session search hides its clear button while the query is empty",
    ],
  },
  {
    version: "1.7.0",
    date: "2026-12-13",
    notes: [
      "New navigation is now the default sidebar: inline session search and status/server/project filters, fixed view presets (Everything, Recent, Needs attention, By project)",
      "Group by Server nests each server's projects under it as a collapsible tree, and sessions drag onto group sections to join them",
      "ServerIA web search provider, a web search provider selector in preferences, and composer dictation through the STT model",
    ],
  },
  {
    version: "1.6.5",
    date: "2026-12-13",
    notes: [
      "Window controls (pin, screenshot, changelog) now show in the vertical tab layout too",
      "The provider editor dialog keeps 16px insets around its controls",
    ],
  },
  {
    version: "1.6.4",
    date: "2026-12-13",
    notes: [
      "Remote access pairing uses the SMI2000 self-hosted relay, so the QR code appears instead of hanging on setting up remote access",
      "The titlebar changelog panel opens: it portals out of the clipping titlebar row",
    ],
  },
  {
    version: "1.6.3",
    date: "2026-12-13",
    notes: [
      "Auto-update countdown: when a new version is staged and no session is working, a 60-second counter appears beside the update arrow and installs at zero; press the version text to stop it",
    ],
  },
  {
    version: "1.6.2",
    date: "2026-12-13",
    notes: ["Auto-update check release: verifies the in-app updater end to end"],
  },
  {
    version: "1.6.1",
    date: "2026-12-13",
    notes: [
      "Factory defaults: a fresh install opens in Night Owl dark with the reference machine's settings, curated model list and no first-run wizard",
    ],
  },
  {
    version: "1.6.0",
    date: "2026-12-12",
    notes: [
      "Uninstall removes every trace: personal settings, provider keys, data and the updater cache",
      "Config, state and data rooted under the app's userData; a reinstall starts like a first install",
    ],
  },
  {
    version: "1.5.0",
    date: "2026-12-12",
    notes: [
      "Titlebar pin button keeps the window on top",
      "Titlebar camera button copies a screenshot to the clipboard",
      "Titlebar button opens the floating changelog",
    ],
  },
  {
    version: "1.4.0",
    date: "2026-12-12",
    notes: [
      "SMI2000 fork credit and logo at the bottom of the about page",
      "Tall provider dialogs scroll instead of clipping",
      "Eye button reveals provider API keys",
      "Exclusive data directory: SMIOpenCode keeps its own sessions",
      "Light factory appearance on first install",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-12-12",
    notes: ["Startup fix: read the channel-specific service registration file (service-prod.json)"],
  },
  {
    version: "1.2.0",
    date: "2026-12-12",
    notes: ["Isolate the NSIS updater cache directory per product"],
  },
  {
    version: "1.1.0",
    date: "2026-12-12",
    notes: ["Release artifacts named smiopencode-*", "Isolate the updater cache directory per product"],
  },
  {
    version: "1.0.0",
    date: "2026-12-12",
    notes: ["First SMIOpenCode release: fork identity and seeded SMI providers"],
  },
]