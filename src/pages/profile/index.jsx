import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Header from "../../components/ui/Header";
import Sidebar from "../../components/ui/Sidebar";
import Icon from "../../components/AppIcon";
import Button from "../../components/ui/Button";
import ChangePassword from "./components/changePassword";
import { useProfiles, useUserById, useUsers } from "hooks/useUsers";
import { canCreate } from "utils/permissions";
import { useQueryClient } from "@tanstack/react-query";
import DealDrawer from "./components/DealDrawer";
import CreateProfileModal from "./components/CreateProfileModal";
import { createProfile, updateprofile } from "services/user.service";
import Input from "../../components/ui/Input";
import TablePagination from "./components/TablePagination";
import { FestiveRule } from "../../components/FestiveOrnament";

const Profile = () => {
  const navigate = useNavigate();
  // EspoCRM-style URL params: /CProfileDetails/<action>/<id?>
  const { action: urlAction, id: urlId } = useParams();

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [hoveredRow, setHoveredRow] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // HR creates directory entries; everyone else only reads and edits their
  // own, so the button is gated on the entity's create right.
  const canCreateProfile = canCreate("CProfileDetails");
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("profile");
  const loginUserStr = localStorage.getItem("login_object");
  const loginUser = loginUserStr ? JSON.parse(loginUserStr) : null;
  const UserId = loginUser?.id;
  const [drawerMode, setDrawerMode] = useState("view");
  const { data: profiles, isLoading } = useProfiles();
  const allProfiles = profiles?.list || [];

  // ── Filtering + pagination ───────────────────────────────────────────────
  // The directory is fetched whole (see fetchProfiles), so both are done here
  // rather than round-tripping the API on every keystroke.
  const [filters, setFilters] = useState({
    name: "",
    email: "",
    department: "",
    employeeCode: "",
  });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  // Only worth showing the filter bar once the list is long enough to search.
  const FILTER_THRESHOLD = 5;
  const showFilters = allProfiles.length > FILTER_THRESHOLD;

  const hasActiveFilter = Object.values(filters).some((v) => v.trim() !== "");

  const filteredProfiles = useMemo(() => {
    const match = (value, term) =>
      !term.trim() ||
      String(value ?? "")
        .toLowerCase()
        .includes(term.trim().toLowerCase());

    return allProfiles.filter(
      (p) =>
        match(p?.name, filters.name) &&
        match(p?.email, filters.email) &&
        match(p?.department, filters.department) &&
        match(p?.employeeCode, filters.employeeCode),
    );
  }, [allProfiles, filters]);

  const totalPages = Math.max(1, Math.ceil(filteredProfiles.length / perPage));
  // Clamp so narrowing the filter can't strand you on a page that no longer exists.
  const safePage = Math.min(page, totalPages);
  const profilesData = filteredProfiles.slice(
    (safePage - 1) * perPage,
    safePage * perPage,
  );

  const handleFilterChange = (field, value) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
    setPage(1);
  };

  const handleClearFilters = () => {
    setFilters({ name: "", email: "", department: "", employeeCode: "" });
    setPage(1);
  };

  // Drawer state derived from URL — single source of truth.
  // /profile                          → drawer closed
  // /CProfileDetails/view/:id         → drawer open, view mode
  // /CProfileDetails/edit/:id         → drawer open, edit mode
  // /CProfileDetails/create           → create form open
  useEffect(() => {
    if (urlAction === "create") {
      setIsDrawerOpen(false);
      setSelectedId(null);
      setIsCreateOpen(canCreateProfile);
    } else if (urlId) {
      setSelectedId((current) =>
        current?.id === urlId ? current : { id: urlId }
      );
      setDrawerMode(urlAction === "edit" ? "edit" : "view");
      setIsDrawerOpen(true);
      setIsCreateOpen(false);
    } else {
      setIsDrawerOpen(false);
      setSelectedId(null);
      setIsCreateOpen(false);
    }
  }, [urlAction, urlId, canCreateProfile]);

  // Promote the {id} placeholder into the full record once the list resolves,
  // so the drawer header (which reads deal?.name) populates instantly.
  useEffect(() => {
    // Search the full directory, not the current page — a deep link can point
    // at a record that pagination or an active filter has scrolled past.
    if (!urlId || !allProfiles.length) return;
    const fullDeal = allProfiles.find((d) => d.id === urlId);
    if (!fullDeal) return;
    setSelectedId((current) => {
      if (current?.id === urlId && !current.name) return fullDeal;
      return current;
    });
  }, [allProfiles, urlId]);
  const handleSidebarToggle = () => {
    setIsSidebarOpen(!isSidebarOpen);
  };

  const handleSidebarClose = () => {
    setIsSidebarOpen(false);
  };
  const formatDate = (date) => {
    if (!date) return "—"; // null / undefined / empty

    const parsedDate = new Date(date);

    if (isNaN(parsedDate.getTime())) return "—"; // invalid date
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })?.format(new Date(date));
  };

  // Deterministic gradient avatar color from name — same person always gets
  // the same color across desktop + mobile, so it acts as a visual identifier.
  const AVATAR_GRADIENTS = [
    "from-violet-500 to-fuchsia-600",
    "from-blue-500 to-cyan-600",
    "from-emerald-500 to-teal-600",
    "from-amber-500 to-orange-600",
    "from-rose-500 to-pink-600",
    "from-indigo-500 to-blue-600",
    "from-purple-500 to-indigo-600",
    "from-sky-500 to-blue-600",
  ];
  const avatarColor = (name) => {
    if (!name) return AVATAR_GRADIENTS[0];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = (hash * 31 + name.charCodeAt(i)) | 0;
    }
    return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
  };

  const handleCreateProfile = async (payload) => {
    if (!canCreateProfile) return;
    const created = await createProfile(payload);
    // The directory is cached for five minutes, so refresh it rather than
    // leaving the new member invisible until the cache expires.
    queryClient.invalidateQueries({ queryKey: ["profiles"] });
    return created;
  };

  const handleCloseCreate = () => {
    setIsCreateOpen(false);
    // Deep-linked at /CProfileDetails/create? Return to the list.
    if (urlAction === "create") navigate("/profile", { replace: true });
  };

  const onDealClick = (deal) => {
    // Set the full record first so the drawer header has data immediately;
    // the URL effect sees the matching id and won't overwrite with a placeholder.
    setSelectedId(deal);
    navigate(`/CProfileDetails/view/${deal.id}`);
  };

  const SkeletonRow = () => (
    <tr className="animate-pulse border-t border-border">
      {/* Checkbox */}
      <td className="p-4">
        <div className="h-4 w-4 bg-muted rounded"></div>
      </td>

      {/* Company */}
      <td className="p-4">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-muted rounded-lg"></div>
          <div>
            <div className="h-4 w-24 bg-muted rounded mb-1"></div>
            <div className="h-3 w-32 bg-muted rounded"></div>
          </div>
        </div>
      </td>

      {/* Industry */}
      <td className="p-4">
        <div className="h-4 w-20 bg-muted rounded"></div>
      </td>

      {/* Type */}
      <td className="p-4">
        <div className="h-4 w-16 bg-muted rounded"></div>
      </td>

      {/* status */}
      <td className="p-4">
        <div className="h-4 w-24 bg-muted rounded"></div>
      </td>
      {/* Next Contact */}
      <td className="p-4">
        <div className="h-4 w-24 bg-muted rounded"></div>
      </td>
      {/* Created At */}
      <td className="p-4">
        <div className="h-4 w-24 bg-muted rounded"></div>
      </td>
      {/* Assign User */}
      <td className="p-4">
        <div className="h-4 w-24 bg-muted rounded"></div>
      </td>

      {/* Actions */}
      <td className="p-4">
        <div className="flex space-x-2">
          <div className="h-8 w-8 bg-muted rounded"></div>
          <div className="h-8 w-8 bg-muted rounded"></div>
        </div>
      </td>
    </tr>
  );
  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-primary/5">
      <Header
        onMenuToggle={handleSidebarToggle}
        isSidebarOpen={isSidebarOpen}
      />
      <Sidebar isOpen={isSidebarOpen} onClose={handleSidebarClose} />
      <main className="app-main pt-16">
        <div className="p-4 lg:p-8">

          {/* Page Header — gradient card with decorative blobs */}
          <div className="mb-6 relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/15 via-primary/5 to-transparent p-4 sm:p-5 lg:p-7 shadow-sm">
            {/* Decorative blurred orbs (purely visual) */}
            <div
              aria-hidden
              className="absolute -top-16 -right-12 w-56 h-56 rounded-full bg-primary/15 blur-3xl pointer-events-none"
            />
            <div
              aria-hidden
              className="absolute -bottom-20 left-1/3 w-48 h-48 rounded-full bg-red-500/25 blur-3xl pointer-events-none"
            />

            <div className="relative flex flex-wrap items-center gap-3 sm:gap-4">
              {/* `shrink-0` is the fix for the stretched pill: without it a
                  flex item gives up width before its text siblings do, so the
                  square tile was squeezed horizontally while keeping its
                  height. Smaller on a phone, where 56px crowded the title. */}
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-red-300 shadow-lg shadow-primary/20 sm:h-14 sm:w-14">
                <Icon name="UsersRound" size={22} className="text-white sm:hidden" />
                <Icon name="UsersRound" size={26} className="hidden text-white sm:block" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="flex items-center gap-3 text-xl font-bold tracking-tight text-foreground sm:text-2xl lg:text-3xl">
                  Profile &amp; Details
                  <FestiveRule />
                </h1>
                <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground sm:text-sm">
                  Manage your team's profile data, departments, and contact info.
                </p>
              </div>
              <div className="flex items-center gap-3 sm:ml-auto">
                <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full border border-primary/20 bg-white/60 dark:bg-white/10 backdrop-blur-sm text-xs font-medium text-primary">
                  <Icon name="Users" size={14} />
                  {allProfiles.length} member
                  {allProfiles.length === 1 ? "" : "s"}
                </div>

                {canCreateProfile && (
                  <Button
                    onClick={() => setIsCreateOpen(true)}
                    className="gap-2 whitespace-nowrap"
                  >
                    <Icon name="Plus" size={16} />
                    <span className="hidden sm:inline">Add Profile</span>
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Settings Content — single card holding the desktop table AND
              the mobile cards as siblings. Cleaned up so loading / empty
              states work in both layouts and no <tr> lives outside a table. */}
          {/* Filters — only once the directory is long enough to be worth
              searching, so a small team doesn't get a bar it never needs. */}
          {showFilters && (
            <div className="mb-4 bg-card border border-border rounded-2xl p-4 lg:p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Icon name="ListFilter" size={16} className="text-primary" />
                  Filter members
                </h3>

                {hasActiveFilter && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleClearFilters}
                    className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <Icon name="X" size={14} />
                    Clear all
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                <Input
                  icon="UserRound"
                  placeholder="Name"
                  className="h-10 rounded-xl"
                  value={filters.name}
                  onChange={(e) => handleFilterChange("name", e.target.value)}
                />
                <Input
                  icon="AtSign"
                  placeholder="Email"
                  className="h-10 rounded-xl"
                  value={filters.email}
                  onChange={(e) => handleFilterChange("email", e.target.value)}
                />
                <Input
                  icon="Building2"
                  placeholder="Department"
                  className="h-10 rounded-xl"
                  value={filters.department}
                  onChange={(e) =>
                    handleFilterChange("department", e.target.value)
                  }
                />
                <Input
                  icon="Hash"
                  placeholder="Employee code"
                  className="h-10 rounded-xl"
                  value={filters.employeeCode}
                  onChange={(e) =>
                    handleFilterChange("employeeCode", e.target.value)
                  }
                />
              </div>

              {hasActiveFilter && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Showing{" "}
                  <span className="font-semibold text-foreground">
                    {filteredProfiles.length}
                  </span>{" "}
                  of {allProfiles.length} members
                </p>
              )}
            </div>
          )}

          <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">

            {/* ===== Desktop Table ===== */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gradient-to-r from-primary/5 via-muted/40 to-transparent border-b border-border">
                  <tr>
                    <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Name
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Department
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Email
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Emp Code
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Modified At
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {isLoading ? (
                    Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)
                  ) : !profilesData?.length ? (
                    <tr>
                      <td colSpan={5}>
                        <div className="flex flex-col items-center justify-center py-16 text-center">
                          <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mb-3">
                            <Icon name="UsersRound" size={24} className="text-muted-foreground" />
                          </div>
                          <p className="text-sm font-medium text-foreground">No profiles yet</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            Team members will appear here once they're added.
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    profilesData.map((deal) => (
                      <tr
                        key={deal?.id}
                        onMouseEnter={() => setHoveredRow(deal?.id)}
                        onMouseLeave={() => setHoveredRow(null)}
                        onClick={() => onDealClick(deal)}
                        className="hover:bg-indigo-50/30 cursor-pointer transition-colors "
                      >
                        {/* Name with gradient avatar */}
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 flex-shrink-0 rounded-full bg-gradient-to-br ${avatarColor(deal?.name)} flex items-center justify-center text-white text-sm font-semibold shadow-sm`}
                            >
                              {(deal?.name || "?").charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-foreground truncate">
                                {deal?.name || "—"}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Department */}
                        <td className="px-5 py-4">
                          <span className="text-sm text-foreground">
                            {deal?.department || "—"}
                          </span>
                        </td>

                        {/* Email */}
                        <td className="px-5 py-4">
                          {deal?.email ? (
                            <a
                              href={`mailto:${deal.email}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-sm text-primary hover:underline break-all"
                            >
                              {deal.email}
                            </a>
                          ) : (
                            <span className="text-sm text-muted-foreground">—</span>
                          )}
                        </td>

                        {/* Emp Code chip */}
                        <td className="px-5 py-4">
                          {deal?.empCode ? (
                            <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-full bg-primary/10 text-primary border border-primary/20">
                              {deal.empCode}
                            </span>
                          ) : (
                            <span className="text-sm text-muted-foreground">—</span>
                          )}
                        </td>

                        {/* Modified At */}
                        <td className="px-5 py-4">
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                            <Icon name="Clock" size={12} />
                            {formatDate(deal?.modifiedAt)}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* ===== Mobile Cards — sibling of desktop table ===== */}
            <div className="md:hidden divide-y divide-border">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="p-4 flex items-start gap-3 animate-pulse">
                    <div className="w-11 h-11 rounded-full bg-muted flex-shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-32 bg-muted rounded" />
                      <div className="h-3 w-24 bg-muted rounded" />
                      <div className="h-3 w-40 bg-muted rounded" />
                    </div>
                  </div>
                ))
              ) : !profilesData?.length ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mb-3">
                    <Icon name="UsersRound" size={24} className="text-muted-foreground" />
                  </div>
                  <p className="text-sm font-medium text-foreground">No profiles yet</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Team members will appear here once they're added.
                  </p>
                </div>
              ) : (
                profilesData.map((deal) => (
                  <button
                    type="button"
                    key={deal?.id}
                    onClick={() => onDealClick(deal)}
                    className="w-full text-left p-4 bg-gradient-to-br from-indigo-50/70 via-transparent to-background hover:from-primary/[0.04] hover:to-primary/[0.08] transition-colors dark:from-indigo-500/10"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-11 h-11 flex-shrink-0 rounded-full bg-gradient-to-br ${avatarColor(deal?.name)} flex items-center justify-center text-white font-semibold shadow-md`}
                      >
                        {(deal?.name || "?").charAt(0).toUpperCase()}
                      </div>

                      <div className="flex-1 min-w-0">
                        {/* The name gets the row to itself. The emp-code chip
                            used to sit beside it and, on a ~340px card, left
                            roughly half the width for a full name — it is a
                            reference number, so it belongs with the other
                            metadata below. */}
                        <h3 className="truncate font-semibold text-foreground">
                          {deal?.name || "—"}
                        </h3>

                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                          {deal?.department && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
                              <Icon name="Briefcase" size={10} />
                              {deal.department}
                            </span>
                          )}
                          {deal?.empCode && (
                            <span className="inline-flex items-center rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                              {deal.empCode}
                            </span>
                          )}
                        </div>

                        {deal?.email && (
                          <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                            <Icon name="Mail" size={11} className="flex-shrink-0" />
                            <span className="truncate">{deal.email}</span>
                          </p>
                        )}

                        <p className="mt-1 text-[11px] text-muted-foreground/80">
                          Modified {formatDate(deal?.modifiedAt)}
                        </p>
                      </div>

                      <Icon
                        name="ChevronRight"
                        size={16}
                        className="flex-shrink-0 self-center text-muted-foreground/60"
                      />
                    </div>
                  </button>
                ))
              )}
            </div>

            {/* Pagination — only when there is more than one page to move to. */}
            {!isLoading && filteredProfiles.length > perPage && (
              <div className="border-t border-border">
                <TablePagination
                  currentPage={safePage}
                  totalPages={totalPages}
                  totalItems={filteredProfiles.length}
                  itemsPerPage={perPage}
                  onPageChange={setPage}
                  onItemsPerPageChange={(value) => {
                    setPerPage(Number(value));
                    setPage(1);
                  }}
                />
              </div>
            )}
          </div>

          <CreateProfileModal
            isOpen={isCreateOpen}
            onClose={handleCloseCreate}
            onCreate={handleCreateProfile}
          />

          <DealDrawer
            deal={selectedId}
            isOpen={isDrawerOpen}
            onClose={() => navigate("/profile", { replace: true })}
            mode={drawerMode}
            onUpdate={(id, data) => updateprofile(id, data)}
          />
        </div>
      </main>
    </div>
  );
};

export default Profile;
