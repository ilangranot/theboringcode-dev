import type { ComponentProps } from "react"
import { FolderGitIcon, GaugeIcon, GitPullRequestIcon, LayoutDashboardIcon } from "lucide-react"

import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"

export const SECTION_LIST = [
  { key: "overview", title: "Overview", Icon: LayoutDashboardIcon },
  { key: "contributions", title: "Contributions", Icon: GitPullRequestIcon },
  { key: "repos", title: "Repos and issues", Icon: FolderGitIcon },
  { key: "limits", title: "Limits and models", Icon: GaugeIcon },
] as const

export type SectionKey = (typeof SECTION_LIST)[number]["key"]

/**
 * The panel's sections, from shadcn's dashboard block.
 *
 * @param props.sectionKey the open section
 * @param props.usernameString who is signed in
 * @param props.sidebarProps passed on to shadcn's Sidebar
 */
export function PanelSidebar({ sectionKey, usernameString, ...sidebarProps }: ComponentProps<typeof Sidebar> & { sectionKey: SectionKey; usernameString: string }) {
  const { setOpenMobile } = useSidebar()
  return (
    <Sidebar collapsible="offcanvas" {...sidebarProps}>
      <SidebarHeader>
        <a href="/" className="flex items-center gap-2 p-1.5 font-semibold"><img src="/apple-touch-icon.png" alt="" className="size-6 rounded" />The Boring Code Dev</a>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {SECTION_LIST.map(({ key, title, Icon }) => (
                <SidebarMenuItem key={key}>
                  <SidebarMenuButton asChild isActive={key === sectionKey}>
                    <a href={`#${key}`} aria-current={key === sectionKey ? "page" : undefined} onClick={() => setOpenMobile(false)}><Icon /><span>{title}</span></a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-1 p-3 text-sm text-muted-foreground">
        <a href="/decisions" className="hover:text-foreground">Decisions console</a>
        <a href="/account" className="hover:text-foreground">{usernameString}</a>
      </SidebarFooter>
    </Sidebar>
  )
}
