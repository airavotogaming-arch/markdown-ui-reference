import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Activity, Building2, CircleUserRound, Clock, Info, MessageCircle, Plug2, Plus, Settings, ShieldAlert, User, Wrench } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarSeparator, useSidebar,
} from "@/components/ui/sidebar";
import { useChat } from "@/lib/chat-store";

export function AppSidebar() {
  const { mode, setMode, threads, activeThread, openThread, newChat, traces, traceBoxOpen, setTraceBoxOpen } = useChat();
  const { setOpenMobile } = useSidebar();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const business = mode === "business";

  const nav = [
    { to: "/", label: "Chat", icon: MessageCircle },
    { to: "/history", label: "History", icon: Clock },
    { to: "/tools", label: "Tools", icon: Wrench },
    { to: "/plugins", label: "Plugins", icon: Plug2 },
    ...(business ? [{ to: "/incidents", label: "Incidents", icon: ShieldAlert }] : []),
    { to: "/settings", label: "Settings", icon: Settings },
    { to: "/about", label: "About", icon: Info },
  ] as const;

  const goHome = () => {
    setOpenMobile(false);
    void navigate({ to: "/" });
  };

  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader className="gap-4 p-3">
        <Link to="/" onClick={() => { newChat(); setOpenMobile(false); }} className="flex items-center gap-2 px-1 pt-1">
          <BrandMark className="size-7" />
          <span className="text-base font-medium">TraceVoid</span>
        </Link>
        <Button
          variant="outline"
          className="w-full border-primary/50 bg-transparent hover:bg-accent"
          onClick={() => { newChat(); goHome(); }}
        >
          <Plus /> New Chat
        </Button>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {nav.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton asChild isActive={path === item.to}>
                    <Link to={item.to} onClick={() => setOpenMobile(false)}>
                      <item.icon /> <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={traceBoxOpen}
                  onClick={() => {
                    setTraceBoxOpen(!traceBoxOpen);
                    setOpenMobile(false);
                  }}
                >
                  <Activity />
                  <span>Trace Box</span>
                  {traces.length > 0 && (
                    <span className="ml-auto rounded-full bg-primary px-1.5 py-0 text-[10px] font-medium leading-4 text-primary-foreground">
                      {traces.length}
                    </span>
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator className="mx-3" />

        <SidebarGroup>
          <SidebarGroupLabel className="text-[11px] uppercase tracking-wide">This session</SidebarGroupLabel>
          <SidebarGroupContent>
            {threads.length === 0 ? (
              <p className="px-2 py-1 text-xs text-muted-foreground">Your checks will appear here.</p>
            ) : (
              <SidebarMenu>
                {threads.slice(0, 12).map((t) => (
                  <SidebarMenuItem key={t.id}>
                    <SidebarMenuButton
                      isActive={path === "/" && activeThread?.id === t.id}
                      onClick={() => { openThread(t.id); goHome(); }}
                      className="text-muted-foreground"
                    >
                      {t.mode === "business" ? <Building2 /> : <MessageCircle />}
                      <span className="truncate">{t.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="gap-3 p-3">
        <div className="rounded-xl bg-card p-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            {business ? <Building2 className="size-4 text-primary" /> : <User className="size-4 text-primary" />}
            {business ? "Business mode" : "Personal mode"}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {business
              ? "Company-aware checks for DemoTech Pvt. Ltd. (demo profile)."
              : "Simple safety checks for your own links, messages and email."}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3 w-full border-primary/50 bg-transparent hover:bg-accent"
            onClick={() => { setMode(business ? "personal" : "business"); goHome(); }}
          >
            Switch to {business ? "Personal" : "Business"}
          </Button>
        </div>
        <div className="flex items-center gap-2 px-1 text-sm">
          <CircleUserRound className="size-6 text-muted-foreground" />
          <span>Guest</span>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
