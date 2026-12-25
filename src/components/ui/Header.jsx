import React, { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";
import HeaderSnow, { isSnowSeason } from "../HeaderSnow";
import { isChristmasSeason } from "../christmas/season";
import LogoSantaHat from "../christmas/LogoSantaHat";
import WalkingSanta from "../christmas/WalkingSanta";
import Icon from "../AppIcon";
import Button from "./Button";

import { fetchNotifications } from "services/notification.service";
import NotificationDropdown from "components/NotificationDropdown";
import { useNotification } from "NotificationContext";
import { useNotificationCount } from "hooks/useNotificationCount";
import { useQueryClient } from "@tanstack/react-query";
import { playChime } from "utils/softChime";
import Avatar from "react-avatar";
import { Link } from "react-router-dom";
import { clearLeadsCache } from "services/leads.service";
import { applyTheme } from "utils/theme";
import ThemeToggle from "./ThemeToggle";
import {
  readCollapsed,
  subscribeCollapsed,
  toggleCollapsed,
} from "utils/sidebarCollapse";
// Last unread count seen, kept outside the component so moving between pages
// (each mounts its own Header) does not count as "new notifications".
let lastUnreadCount = null;

const Header = ({ onMenuToggle, isSidebarOpen = false }) => {
  // One button, two jobs. Below `lg` the sidebar is an overlay, so it opens
  // and closes the drawer; from `lg` up it collapses the rail. On desktop it
  // sits just past the rail's right edge, because this bar starts where the
  // sidebar ends.
  const [isDesktop, setIsDesktop] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches,
  );
  const [isRailCollapsed, setIsRailCollapsed] = useState(readCollapsed);

  useEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)");
    const onChange = (e) => setIsDesktop(e.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  useEffect(() => subscribeCollapsed(setIsRailCollapsed), []);

  const reduceMotion = useReducedMotion();

  const handleMenuClick = () => {
    if (isDesktop) toggleCollapsed();
    else onMenuToggle?.();
  };

  const LogInuserstr = localStorage.getItem("login_object");
  const LogInuser = LogInuserstr ? JSON.parse(LogInuserstr) : null;

  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);
  const [isHelpDropdownOpen, setIsHelpDropdownOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();


  const handleUserDropdownToggle = () => {
    setIsUserDropdownOpen(!isUserDropdownOpen);
    setIsHelpDropdownOpen(false);
  };

  const handleHelpDropdownToggle = () => {
    setIsHelpDropdownOpen(!isHelpDropdownOpen);
    setIsUserDropdownOpen(false);
  };

  const handleDropdownClose = () => {
    setIsUserDropdownOpen(false);
    setIsHelpDropdownOpen(false);
  };

  const handleLogout = () => {
    // Implement logout logic
    console.log("User Logout");
    // 1️⃣ Clear auth data
    localStorage.removeItem("auth_token");
    localStorage.removeItem("username");
    localStorage.removeItem("rememberMe");
    localStorage.removeItem("auth_token");
    localStorage.removeItem("login_object");
    localStorage.removeItem("acl");
    localStorage.removeItem("isAuthenticated");

    // clear cache
    clearLeadsCache();

    // Back to the default palette — storage is empty now, so this clears any
    // per-user theme instead of leaving it on the login screen.
    applyTheme(null);

    // 2️⃣ Close dropdown
    handleDropdownClose();

    // 3️⃣ Redirect to login
    navigate("/login", { replace: true });
  };

  const handleProfileClick = () => {
    // Navigate to profile
    console.log("Profile clicked");
    navigate("/profile");
    handleDropdownClose();
  };

  const handleSettingsClick = () => {
    handleDropdownClose();
  };
  const { open, setOpen, setNotifications } = useNotification();
  const queryClient = useQueryClient();

  const handleClick = async () => {
    setOpen(!open);

    // fetch only when opening
    if (!open) {
      const data = await fetchNotifications();
      setNotifications(data.list || []);
      // EspoCRM may count them as read once listed; refresh the badge.
      queryClient.invalidateQueries({ queryKey: ["notification-count"] });
    }
  };
  const { data } = useNotificationCount();
  const count = data || 0;

  // Soft chime when the unread count goes UP, i.e. a new notification
  // arrived. Remembered across pages (each page mounts its own Header), and
  // silent on the first value after login or a reload.
  useEffect(() => {
    const n = Number(data);
    if (data == null || !Number.isFinite(n)) return;
    if (lastUnreadCount !== null && n > lastUnreadCount) playChime();
    lastUnreadCount = n;
  }, [data]);
  return (
    <>
      {/* No `left-0` here on purpose. `.app-header` lives in @layer components
          and Tailwind utilities come after it in the cascade, so `left-0` won
          and the bar stayed full width — which put its left end underneath the
          z-50 sidebar, hiding the hamburger. `left` is set by the class alone:
          0 by default, the rail's width from `lg` up. */}
      <header className="app-header fixed top-0 right-0 h-16 bg-background border-b border-border z-40">
        {/* Winter only: snow falling behind the header content. */}
        {isSnowSeason() && <HeaderSnow />}
        {/* Christmas only: Santa walking along the snow, behind the buttons. */}
        {isChristmasSeason() && <WalkingSanta />}
        <div className="relative flex items-center justify-between h-full pl-3 pr-4 lg:pl-1.5 lg:pr-6">
          {/* Left Section - Mobile Menu & Logo */}
          <div className="flex items-center space-x-4">
            {/* One menu button for both behaviours. Below `lg` the sidebar
                is an overlay, so this opens and closes the drawer; from `lg`
                up it collapses and expands the rail. Same control, same
                place, whichever the viewport is. */}
            <Button
              variant="ghost"
              size="icon"
              onClick={handleMenuClick}
              aria-label={
                isDesktop
                  ? isRailCollapsed
                    ? "Expand navigation menu"
                    : "Collapse navigation menu"
                  : "Toggle navigation menu"
              }
              aria-expanded={isDesktop ? !isRailCollapsed : isSidebarOpen}
            >
              {/* The icon turns rather than cutting between states, so the
                  button reads as one control changing rather than two icons
                  swapping. Mobile keeps the X, which is a different meaning
                  (close) and should not be dressed up as the same thing. */}
              <motion.span
                className="flex items-center justify-center"
                animate={{
                  rotate: reduceMotion ? 0 : isDesktop && isRailCollapsed ? 90 : 0,
                }}
                whileTap={reduceMotion ? undefined : { scale: 0.88 }}
                transition={{ type: "spring", stiffness: 420, damping: 24 }}
              >
                <Icon
                  name={!isDesktop && isSidebarOpen ? "X" : "Menu"}
                  size={20}
                />
              </motion.span>
            </Button>

            {/* Mobile brand — the logo only.

                The "CRM" word mark and the "ACL" badge used to sit beside it.
                On a phone this bar also carries the menu, theme, notification
                and account controls, and the mark already says the brand, so
                the words were the part competing for width. Desktop shows the
                full name in the sidebar's own header row. */}
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-mahroon-200 lg:hidden">
              <img
                src="/assets/images/aajneeti-favicon.png"
                alt="Aajneeti Connect"
                className="h-5 w-5 object-contain"
              />
              {isChristmasSeason() && (
                <LogoSantaHat className="-right-2.5 -top-3 h-[15px] w-[18px] rotate-[18deg]" />
              )}
            </div>

          </div>

          {/* Right Section - Actions & User */}
          <div className="flex items-center space-x-2">
            <ThemeToggle />

            <div className="relative">
              {/* Notifications */}
              <Button
                variant="ghost"
                size="icon"
                className="orb-button relative rounded-full hover:bg-transparent"
                aria-label="Notifications"
                onClick={handleClick}
              >
                <Icon
                  name="Bell"
                  size={18}
                  strokeWidth={1.75}
                  className="bell-swing text-foreground"
                />
                {count > 0 && (
                  <span className="badge-pop absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-background">
                    {count}
                  </span>
                )}
              </Button>
              <NotificationDropdown />
            </div>
            {/* User Dropdown */}
            <div className="relative">
              <button
                onClick={handleUserDropdownToggle}
                className="flex items-center space-x-3 p-2 rounded-lg hover:bg-muted transition-smooth"
                aria-label="User account menu"
              >
                <div className="w-8 h-8 rounded-full flex items-center justify-center">
                  <span className="text-sm font-medium text-primary-foreground">
                    <Avatar name={LogInuser.username} size="32" round={true} />
                  </span>
                </div>
                <div className="hidden sm:block text-left">
                  <div className="text-sm font-medium text-foreground">
                    {LogInuser.username}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Aajneeti Connect ltd
                  </div>
                </div>
                <Icon
                  name="ChevronDown"
                  size={16}
                  className={`transition-transform ${isUserDropdownOpen ? "rotate-180" : ""}`}
                />
              </button>
              {isUserDropdownOpen && (
                <>
                  {/* Overlay */}
                  <div
                    className="fixed inset-0 z-40 backdrop-blur-[1px]"
                    onClick={handleDropdownClose}
                  />

                  {/* Dropdown Card */}
                  <div className="shine-border absolute right-0 mt-3 w-72 rounded-xl border border-border bg-popover/95 backdrop-blur-xl shadow-[0_8px_30px_rgba(0,0,0,0.18)] z-50 overflow-hidden">

                    {/* Profile Section */}
                    <div className="px-5 py-4 border-b border-border">
                      <div className="flex items-center gap-3">

                        {/* Avatar */}
                        <div className="w-11 h-11 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-md">
                          <span className="text-sm font-semibold text-white tracking-wide">
                            ACL
                          </span>
                        </div>

                        {/* User Info */}
                        <div className="leading-tight">
                          <p className="text-sm font-semibold text-foreground">
                            {LogInuser.username}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Aajneeti Connect Ltd
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="py-2">

                      {/* Profile Button */}
                      <button
                        onClick={handleProfileClick}
                        className="group flex items-center w-full px-5 py-2.5 text-sm text-foreground hover:bg-muted transition-all duration-200"
                      >
                        <Icon
                          name="User"
                          size={16}
                          className="mr-3 text-muted-foreground group-hover:text-primary transition"
                        />
                        <span className="group-hover:translate-x-0.5 transition">
                          Profile Settings
                        </span>
                      </button>

                      {/* Divider */}
                      <div className="my-2 border-t border-border" />

                      {/* Logout Button */}
                      <button
                        onClick={handleLogout}
                        className="group flex items-center w-full px-5 py-2.5 text-sm text-destructive hover:bg-destructive/10 transition-all duration-200"
                      >
                        <Icon
                          name="LogOut"
                          size={16}
                          className="mr-3 text-destructive group-hover:scale-110 transition"
                        />
                        <span className="group-hover:translate-x-0.5 transition">
                          Sign Out
                        </span>
                      </button>

                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Backdrop for mobile dropdowns.
          Lives OUTSIDE the <header> (which is z-40), so its z-index must stay
          BELOW 40 — otherwise it ties with the header in the root stacking
          context, paints on top of it (later-in-DOM wins), and intercepts
          clicks on the dropdown card. The header's inline overlay already
          handles outside-click-to-close; this one is just for the dim. */}
      {(isUserDropdownOpen || isHelpDropdownOpen) && (
        <div
          className="fixed inset-0 bg-black/20 z-30 lg:hidden"
          onClick={handleDropdownClose}
        />
      )}
    </>
  );
};

export default Header;
