# 0001: Sidebar filter menu workarounds

`overlay/apps/web/src/home/SidebarFilterMenu.tsx` started as T3 Code's `SidebarProjectScopeMenu.tsx`.
These reasons came with it as code comments.

- **Its own component.** It holds the open and search state and the virtualized list, so opening or
  filtering never re-renders the sidebar's thread rows.
- **Ignoring one selection after project settings open.** Safari may send a click after Ctrl+click opens
  settings. `suppressNextScopeChangeRef` drops that selection until the menu is opened again.
- **Cancelling every value change.** Cancelling skips Base UI's commit, which would freeze the search
  query, and keeps the menu from closing.
- **Returning focus only after a keyboard close.** Refocusing the button after a pointer close shows its
  focus ring and opens its tooltip.
