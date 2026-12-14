import { createSimpleContext } from "@opencode/ui/context"
import { createNavigationGroups } from "./groups"
import { createNavigationGroupsPrune } from "./sidebar"

/**
 * One navigation group store per window, shared by the sidebar, its tabs and the new-session dialog, so a group
 * picked there lands in the list the reader sees.
 */
export const { use: useNavigationGroups, provider: NavigationGroupsProvider } = createSimpleContext({
  name: "NavigationGroups",
  gate: false,
  init: () => {
    const groups = createNavigationGroups()

    createNavigationGroupsPrune(groups)

    return groups
  },
})