import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet";
import Header from "../../components/ui/Header";
import Sidebar from "../../components/ui/Sidebar";
import Icon from "../../components/AppIcon";
import { useReport } from "hooks/useReport";
import { useUsers } from "hooks/useUsers";
import { localDay } from "utils/espoDate";
import FilterControls from "./components/FilterControls";
import TablePagination from "./components/TablePagination";
import DealsTable from "./components/DealsTable";
import ReportHeader from "./components/ReportHeader";
import ReportSummary from "./components/ReportSummary";
import { useReportSummary } from "./hooks/useReportSummary";
import { getPeriod, presetFilters } from "./utils/reportPeriod";
import { buildShareText, sourceLabel } from "./utils/buildReport";

const DEFAULT_FILTERS = {
  search: "",
  status: "",
  sector: "",
  source: "",
  assignUser: "",
  dateType: "today",
  closeDateFrom: "",
  closeDateTo: "",
};

const Reports = () => {
  const navigate = useNavigate();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [limit, setLimit] = useState(20);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  // Which number was clicked: { label, statusIn?, source? }. It narrows the
  // table only, so the report above keeps showing the whole picture.
  const [drill, setDrill] = useState(null);
  const [sortConfig, setSortConfig] = useState({ key: "createdAt", direction: "desc" });
  const tableRef = useRef(null);

  // `today` is a dependency so a page left open overnight moves to the new day.
  const today = localDay();
  const period = useMemo(
    () => getPeriod(filters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filters.dateType, filters.closeDateFrom, filters.closeDateTo, today],
  );

  const { report, loading, isSwitching, isFetching, updatedAt, refresh } =
    useReportSummary(filters, period);

  const tableFilters = useMemo(
    () => ({
      ...filters,
      ...(period ? { createdRange: period.range } : {}),
      ...(drill?.statusIn ? { statusIn: drill.statusIn } : {}),
      ...(drill?.source ? { source: drill.source } : {}),
    }),
    [filters, period, drill],
  );
  const { data: leadsData, isLoading } = useReport({ limit, page, filters: tableFilters });
  const leads = leadsData?.list || [];
  const total = leadsData?.total || 0;

  const { data: usersData } = useUsers();
  const personName = filters.assignUser
    ? usersData?.list?.find((u) => u.id === filters.assignUser)?.name ||
      report?.people.find((p) => p.id === filters.assignUser)?.name ||
      ""
    : "";

  // Close sidebar when the window grows into the desktop layout
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) setIsSidebarOpen(false);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const handleFiltersChange = (next) => {
    setFilters(next);
    setDrill(null);
    setPage(1);
  };

  const handleDrill = (next) => {
    setDrill(next);
    setPage(1);
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    tableRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  };

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev?.key === key && prev?.direction === "asc" ? "desc" : "asc",
    }));
  };

  const canShare =
    Boolean(report?.leads) && !isSwitching && !Object.values(loading).some(Boolean);
  const handleShare = () => {
    const scope = [filters.source && sourceLabel(filters.source), filters.sector]
      .filter(Boolean)
      .join(" · ");
    const text = buildShareText({
      ...report,
      period,
      personName,
      asOf: new Date(updatedAt || Date.now()),
      scope: scope && `New leads: only ${scope}`,
    });
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  return (
    <>
      <Helmet>
        <title>CRM Reports</title>
        <meta
          name="description"
          content="New leads, calls, meetings and follow-ups for any day, week or month"
        />
      </Helmet>
      <div className="min-h-screen bg-background">
        <Header
          onMenuToggle={() => setIsSidebarOpen((open) => !open)}
          isSidebarOpen={isSidebarOpen}
        />
        <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

        <main className="app-main pt-16">
          <div className="p-4 lg:p-8">
            <ReportHeader
              period={period}
              assignUser={filters.assignUser}
              onPreset={(id) => handleFiltersChange({ ...filters, ...presetFilters(id) })}
              onPerson={(id) => handleFiltersChange({ ...filters, assignUser: id })}
              onShare={handleShare}
              canShare={canShare}
              onRefresh={refresh}
              isFetching={isFetching}
              updatedAt={updatedAt}
            />

            {report && (
              <ReportSummary
                period={period}
                report={report}
                loading={loading}
                isSwitching={isSwitching}
                filters={filters}
                onDrill={handleDrill}
                onPerson={(id) =>
                  handleFiltersChange({ ...filters, assignUser: filters.assignUser === id ? "" : id })
                }
              />
            )}

            <div ref={tableRef} className="scroll-mt-20">
              <FilterControls
                filters={filters}
                onFiltersChange={handleFiltersChange}
                onClearFilters={() => handleFiltersChange(DEFAULT_FILTERS)}
                dealCount={total}
                selectedCount={0}
              />

              {drill && (
                <div className="-mt-2 mb-4 flex items-center gap-2 text-sm text-muted-foreground">
                  Showing only
                  <button
                    type="button"
                    onClick={() => {
                      setDrill(null);
                      setPage(1);
                    }}
                    title="Show all leads"
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card py-1 pl-3 pr-2 font-medium text-foreground hover:text-primary"
                  >
                    {drill.label}
                    <Icon name="X" size={14} />
                  </button>
                </div>
              )}

              {/* The server already sends just this page, so the table must not
                  slice it again: with the real page number, page 2 was empty. */}
              <DealsTable
                deals={leads}
                sortConfig={sortConfig}
                onDealClick={(lead) => navigate(`/Lead/view/${lead.id}`)}
                onSort={handleSort}
                currentPage={1}
                itemsPerPage={limit}
                isLoading={isLoading}
              />
              <TablePagination
                currentPage={page}
                totalPages={Math.ceil(total / limit)}
                totalItems={total}
                itemsPerPage={limit}
                onPageChange={setPage}
                onItemsPerPageChange={(val) => {
                  setLimit(val);
                  setPage(1);
                }}
              />
            </div>
          </div>
        </main>
      </div>
    </>
  );
};

export default Reports;
