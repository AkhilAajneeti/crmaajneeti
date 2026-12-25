import React, { useState, useMemo, useEffect } from "react";
import { useCarriedSelection } from "hooks/useCarriedSelection";
import { useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet";
import toast from "react-hot-toast";
import Header from "../../components/ui/Header";
import Sidebar from "../../components/ui/Sidebar";
import Icon from "../../components/AppIcon";
import Button from "../../components/ui/Button";
import DealsTable from "./components/DealsTable";
import DealsFilters from "./components/DealsFilters";
import DealDrawer from "./components/DealDrawer";
import TablePagination from "./components/TablePagination";
import { deleteActivity } from "services/leads.service";
import { useAllMeetings, useMeetings } from "hooks/useMeetings";
import { useMeeting } from "hooks/useMeeting";
import { useQueryClient } from "@tanstack/react-query";

import {
  bulkDeleteMeeting,
  createMeeting,
  deleteMeeting,
  updateMeeting,
} from "services/meeting.service";
import ConfirmDeleteModal from "./components/ConfirmDeleteModal";
import { canCreate, canDelete, canEdit, canGlobal } from "utils/permissions";
import { FestiveRule } from "../../components/FestiveOrnament";

const MeetingPage = () => {
  const navigate = useNavigate();
  // EspoCRM-style URL params: /Meeting/<action>/<id?>
  const { action: urlAction, id: urlId } = useParams();

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedDeal, setSelectedDeal] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  // Survives the remount when Mass Update opens (another route), dropped
  // when the user leaves this module. See hooks/useCarriedSelection.
  const [selectedDeals, setSelectedDeals, dropCarriedSelection] = useCarriedSelection("/meeting", "Meeting");
  const queryClient = useQueryClient();
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [mode, setMode] = useState("view");
  const [limit, setLimit] = useState(20);
  const [page, setPage] = useState(1);
  // Newest meeting date first by default; the table headers change it.
  const [sortConfig, setSortConfig] = useState({
    key: "dateStart",
    direction: "desc",
  });
  const [filters, setFilters] = useState({
    search: "",
    status: "",
    priority: "",
    assignUser: "",
    startDate: "",
    endDate: "",
    dateType: "",
  });
  const canCreateMeeting = canCreate("Meeting");
  const canEditMeeting = canEdit("Meeting");
  const canDeleteMeeting = canDelete("Meeting");
  const canMassUpdateMeeting = canGlobal("massUpdatePermission") && canEditMeeting;
  const { data, isLoading } = useAllMeetings({ limit, page, filters, sort: sortConfig });

  const leads = data?.list || [];
  const total = data?.total || [];
  const loading = isLoading;

  const { data: selectedDealData } = useMeeting(
    selectedDeal?.id,
    isDrawerOpen && !!selectedDeal?.id,
  );

  // Drawer state derived from URL — single source of truth.
  // /meeting                  → drawer closed
  // /Meeting/view/:id         → drawer open, view mode, record :id
  // /Meeting/edit/:id         → drawer open, edit mode, record :id
  // /Meeting/create           → drawer open, add mode (drawer's create flow uses "add")
  // /Meeting/mass-update      → drawer open, mass-update mode (uses selectedDeals)
  useEffect(() => {
    if (urlAction === "create") {
      setSelectedDeal(null);
      setMode("add");
      setIsDrawerOpen(true);
    } else if (urlAction === "mass-update") {
      setSelectedDeal(null);
      setMode("mass-update");
      setIsDrawerOpen(true);
    } else if (urlId) {
      // Minimal placeholder so useMeeting fires; drawer renders from
      // selectedDealData (the fetched record), so no promote step is needed.
      setSelectedDeal((current) =>
        current?.id === urlId ? current : { id: urlId }
      );
      setMode(urlAction === "edit" ? "edit" : "view");
      setIsDrawerOpen(true);
    } else {
      setIsDrawerOpen(false);
      setSelectedDeal(null);
      setMode("view");
    }
  }, [urlAction, urlId]);

  const handleDealClick = (deal) => {
    navigate(`/Meeting/view/${deal.id}`);
  };

  const totalPages = Math.ceil(total / limit);

  const handleMenuToggle = () => {
    setIsSidebarOpen(!isSidebarOpen);
  };

  const handleSidebarClose = () => {
    setIsSidebarOpen(false);
  };

  const handleAddMeeting = () => {
    if (!canCreateMeeting) return;
    navigate("/Meeting/create");
  };

  const handleDrawerClose = () => {
    // Replace so browser-back doesn't re-open the drawer you just closed.
    navigate("/meeting", { replace: true });
  };

  const handleCreateMeeting = async (payload) => {
    if (!canCreateMeeting) return;
    try {
      await createMeeting(payload); // API
      queryClient.invalidateQueries(["meetings"]);
      // Pick up its reminders now, not at the next 2-minute check.
      queryClient.invalidateQueries({ queryKey: ["meeting-reminders"] });
      toast.success("Meeting created successfully");
    } catch (err) {
      console.error("Meeting creation failed", err);
      toast.error("Meeting could not be created");
    }
  };

  const handleUpdateMeeting = async (id, payload) => {
    if (!canEditMeeting) return;
    await updateMeeting(id, payload);
    queryClient.invalidateQueries(["meetings"]);
    queryClient.invalidateQueries({ queryKey: ["meeting-reminders"] });
  };

  const handleDeleteMeeting = async (id) => {
    if (!canDeleteMeeting) return;
    try {
      toast.loading("Deleting meeting...", { id: "delete-lead" });
      await deleteMeeting(id);
      queryClient.invalidateQueries(["meetings"]);
      toast.success("Meeting deleted successfully", {
        id: "delete-lead",
      });
    } catch (err) {
      toast.error("Delete failed", { id: "delete-lead" });
    }
  };

  const handleDeleteActivity = async (id) => {
    try {
      await deleteActivity(id); // API call
      queryClient.invalidateQueries(["meetings"]);
      toast.success("Activity deleted successfully");
    } catch (err) {
      console.error("Delete failed", err);
    }
  };

  const handleSelectDeal = (dealId, isSelected) => {
    if (isSelected) {
      setSelectedDeals([...selectedDeals, dealId]);
    } else {
      setSelectedDeals(selectedDeals?.filter((id) => id !== dealId));
    }
  };

  const handleSelectAll = (isSelected) => {
    if (isSelected) {
      const currentPageDeals = filteredAndSortedDeals
        ?.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
        ?.map((deal) => deal?.id);
      setSelectedDeals([...new Set([...selectedDeals, ...currentPageDeals])]);
    } else {
      const currentPageDeals = filteredAndSortedDeals
        ?.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
        ?.map((deal) => deal?.id);
      setSelectedDeals(
        selectedDeals?.filter((id) => !currentPageDeals?.includes(id)),
      );
    }
  };

  const handleSort = (key) => {
    setSortConfig((prevConfig) => ({
      key,
      direction:
        prevConfig?.key === key && prevConfig?.direction === "asc"
          ? "desc"
          : "asc",
    }));
  };

  const handleFiltersChange = (newFilters) => {
    setFilters(newFilters);
    setCurrentPage(1);
  };

  const handleClearFilters = () => {
    setFilters({
      search: "",
      status: "",
      priority: "",
      assignUser: "",
      startDate: "",
      endDate: "",
      dateType: "",
    });
    setCurrentPage(1);
  };

  const handleBulkAction = (action) => {
    if (action === "mass-update") {
      if (!canMassUpdateMeeting) return;
      if (!selectedDeals.length) {
        toast.error("Select at least one meeting");
        return;
      }
      navigate("/Meeting/mass-update");
      return;
    }

    if (action === "delete") {
      if (!canDeleteMeeting) return;
      if (!selectedDeals.length) {
        toast.error("Select at least one meeting");
        return;
      }

      setShowDeleteConfirm(true);
      return;
    }
  };
  const handleConfirmBulkDelete = async () => {
    if (!canDeleteMeeting) return;
    try {
      toast.loading("Deleting meetings...", { id: "bulk-delete" });

      await bulkDeleteMeeting(selectedDeals);
      queryClient.invalidateQueries(["meetings"]);
      setSelectedDeals([]);
      setShowDeleteConfirm(false);

      toast.success("Selected meetings deleted", {
        id: "bulk-delete",
      });
    } catch (err) {
      console.error(err);
      toast.error("Failed to delete meetings", {
        id: "bulk-delete",
      });
    }
  };

  const handlePageChange = (page) => {
    setCurrentPage(page);
  };

  const handleItemsPerPageChange = (newItemsPerPage) => {
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1);
  };
  const handleBulkUpdateMeet = async (payload) => {
    // The drawer navigates back to the list before this finishes, so this
    // instance is gone by the time setSelected([]) below runs. Clear the
    // carried selection now, or the new list page would re-tick these rows.
    dropCarriedSelection();
    if (!canMassUpdateMeeting) return;
    try {
      toast.loading("Updating meeting...", { id: "bulk-update" });

      await Promise.all(selectedDeals.map((id) => updateMeeting(id, payload)));

      toast.success(`${selectedDeals.length} meeting${selectedDeals.length === 1 ? "" : "s"} updated`, {
        id: "bulk-update",
      });

      queryClient.invalidateQueries(["meetings"]);

      setSelectedDeals([]);
      setIsDrawerOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Mass update failed", { id: "bulk-update" });
    }
  };

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
    setPage(1);
  }, [filters]);

  return (
    <>
      <Helmet>
        <title>Meetings - Aajneeti Connect ltd</title>
        <meta
          name="description"
          content="Manage and track your sales deals with comprehensive filtering and pipeline management tools."
        />
      </Helmet>
      <div className="min-h-screen bg-background">
        <Header onMenuToggle={handleMenuToggle} isSidebarOpen={isSidebarOpen} />
        <Sidebar isOpen={isSidebarOpen} onClose={handleSidebarClose} />

        <main className="app-main pt-16">
          <div className="p-4 lg:p-6">
            {/* Page Header */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
              <div>
                <h1 className="flex items-center gap-3 text-2xl lg:text-3xl font-bold text-foreground">
                  Meetings
                  <FestiveRule />
                </h1>
                <p className="text-muted-foreground mt-1">
                  Track and manage your meetings
                </p>
              </div>
              <div className="flex items-center space-x-3 justify-end">
                {canCreateMeeting && (
                  <Button onClick={handleAddMeeting} className="linearbg-1 text-white hover:text-white">
                    <Icon name="Plus" size={16} className="mr-2" />
                    New Meeting
                  </Button>
                )}
              </div>
            </div>

            {/* Filters */}
            <DealsFilters
              filters={filters}
              onFiltersChange={handleFiltersChange}
              onClearFilters={handleClearFilters}
              dealCount={total}
              onBulkAction={handleBulkAction}
              selectedCount={selectedDeals?.length}
              canDelete={canDeleteMeeting}
              canMassUpdate={canMassUpdateMeeting}
            />

            {/* Deals Table */}
            <DealsTable
              deals={leads}
              selectedDeals={selectedDeals}
              onSelectDeal={handleSelectDeal}
              onSelectAll={handleSelectAll}
              onDealClick={handleDealClick}
              sortConfig={sortConfig}
              onSort={handleSort}
              currentPage={page}
              itemsPerPage={limit}
              onDelete={handleDeleteMeeting}
              isLoading={loading}
              canEdit={canEditMeeting}
              canDelete={canDeleteMeeting}
            />

            {/* Pagination */}
            <TablePagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={total}
              itemsPerPage={limit}
              onPageChange={setPage}
              onItemsPerPageChange={(newLimit) => {
                setLimit(newLimit);
                setPage(1);
              }}
            />
          </div>
        </main>

        {/* Deal Drawer */}
        <DealDrawer
          deal={selectedDealData}
          selectedIds={selectedDeals}
          mode={mode}
          isOpen={isDrawerOpen}
          onCreate={handleCreateMeeting}
          onUpdate={handleUpdateMeeting}
          onClose={handleDrawerClose}
          onDelete={handleDeleteActivity}
          onBulkUpdate={handleBulkUpdateMeet}
        />
        <ConfirmDeleteModal
          open={showDeleteConfirm}
          title="Delete Selected Meetings"
          description={`Are you sure you want to delete ${selectedDeals.length} meeting(s)? This action cannot be undone.`}
          onCancel={() => setShowDeleteConfirm(false)}
          onConfirm={handleConfirmBulkDelete}
        />
      </div>
    </>
  );
};

export default MeetingPage;
