import React, { useState, useMemo, useEffect } from "react";
import Icon from "../../../components/AppIcon";
import Button from "../../../components/ui/Button";

import Select from "../../../components/ui/Select";
import { Checkbox } from "../../../components/ui/Checkbox";

// Initials from a person's name: "Rani Muskan" -> "RM", "ANCHALA ." -> "A"
const getInitials = (name) => {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter((p) => /[a-z0-9]/i.test(p));
  const first = parts[0]?.[0] || "";
  const second = parts[1]?.[0] || "";
  return (first + second).toUpperCase() || "?";
};

// Deterministic avatar color so the same person always gets the same tone.
const AVATAR_COLORS = [
  "bg-emerald-500",
  "bg-pink-500",
  "bg-red-500",
  "bg-blue-500",
  "bg-violet-500",
  "bg-amber-500",
  "bg-cyan-500",
  "bg-rose-500",
  "bg-teal-500",
  "bg-indigo-500",
];

const getAvatarColor = (name) => {
  if (!name) return "bg-gray-400";
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
};

// Avatar + name pill (used for person fields like "Created By").
const UserPill = ({ name }) => {
  if (!name) return <span className="text-muted-foreground text-sm">—</span>;
  return (
    <span
      title={name}
      className="inline-flex items-center gap-2 pl-1 pr-3 py-1 max-w-[180px] rounded-full border border-border bg-background shadow-sm"
    >
      <span
        className={`flex items-center justify-center shrink-0 h-7 w-7 rounded-full text-[11px] font-semibold text-white ${getAvatarColor(
          name
        )}`}
      >
        {getInitials(name)}
      </span>
      <span className="text-sm font-medium text-foreground truncate min-w-0">
        {name}
      </span>
    </span>
  );
};

const AccountsTable = ({
  accounts,
  onRowClick,
  onBulkAction,
  onSelectionChange,
  // Rows already ticked when the table mounts. The page remounts when Mass
  // Update opens (/Account/mass-update is another route); starting from an
  // empty Set here pushed [] up through onSelectionChange and wiped the
  // selection the drawer was about to use.
  initialSelectedIds = [],
  isLoading,
  page,
  setPage,
  total,
  limit,
  setLimit,
  canEdit = true,
  canDelete = true,
  canExport = true,
  canMassUpdate = true,
}) => {
  // do some changes

  const [selectedRows, setSelectedRows] = useState(() => new Set(initialSelectedIds));
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });
  // const [page, setpage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState({});
  const [visibleColumns, setVisibleColumns] = useState({
    name: true,
    type: true,
    modifiedat: true,
    createdat: true,
    createdby: true,
    industry: false,
    actions: true,
  });

  const columns = [
    { key: "name", label: "Account Name", sortable: true },
    { key: "industry", label: "	Industry", sortable: true },
    { key: "type", label: "	Type", sortable: true },
    { key: "modifiedat", label: "	Modified At", sortable: true },
    { key: "createdat", label: "Created At", sortable: true },
    { key: "createdby", label: "Created By", sortable: true },
    { key: "actions", label: "Actions", sortable: false },
  ];

  const pageSizeOptions = [
    { value: 10, label: "10 per page" },
    { value: 25, label: "25 per page" },
    { value: 50, label: "50 per page" },
    { value: 100, label: "100 per page" },
  ];

  // Colored pill styling per account type
  const getTypeColor = (type) => {
    switch (type) {
      case "CPL":
        return "bg-blue-100 text-blue-700 ring-1 ring-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-500/30";
      case "Retainer":
        return "bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30";
      case "Hybrid":
        return "bg-violet-100 text-violet-700 ring-1 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30";
      default:
        return "bg-muted text-foreground ring-1 ring-border";
    }
  };

  // Filter and sort data
  const filteredAndSortedData = useMemo(() => {
    let filtered = accounts?.filter((account) => {
      // Global filter
      if (globalFilter) {
        const searchTerm = globalFilter?.toLowerCase();
        const searchableFields = [
          account?.name,
          account?.industry,
        ];
        if (
          !searchableFields?.some((field) =>
            field?.toLowerCase()?.includes(searchTerm),
          )
        ) {
          return false;
        }
      }

      // Column filters
      for (const [key, value] of Object.entries(columnFilters)) {
        if (
          value &&
          account?.[key] &&
          !account?.[key]?.toLowerCase()?.includes(value?.toLowerCase())
        ) {
          return false;
        }
      }

      return true;
    });

    // Sort data
    if (sortConfig?.key) {
      filtered?.sort((a, b) => {
        let aValue = a?.[sortConfig?.key];
        let bValue = b?.[sortConfig?.key];

        // Handle different data types
        if (sortConfig?.key === "revenue" || sortConfig?.key === "dealValue") {
          aValue = parseFloat(aValue?.replace(/[$,]/g, "")) || 0;
          bValue = parseFloat(bValue?.replace(/[$,]/g, "")) || 0;
        } else if (sortConfig?.key === "lastActivity") {
          aValue = new Date(aValue);
          bValue = new Date(bValue);
        } else if (typeof aValue === "string") {
          aValue = aValue?.toLowerCase();
          bValue = bValue?.toLowerCase();
        }

        if (aValue < bValue) return sortConfig?.direction === "asc" ? -1 : 1;
        if (aValue > bValue) return sortConfig?.direction === "asc" ? 1 : -1;
        return 0;
      });
    }

    return filtered;
  }, [accounts, globalFilter, columnFilters, sortConfig]);

  // Pagination
  const totalPages = Math.ceil(total / limit);


  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction:
        prev?.key === key && prev?.direction === "asc" ? "desc" : "asc",
    }));
  };

  const handleSelectAll = (checked) => {
    if (checked) {
      setSelectedRows(new Set(accounts.map((account) => account.id)));
    } else {
      setSelectedRows(new Set());
    }
  };

  const handleSelectRow = (id, checked) => {
    const newSelected = new Set(selectedRows);
    if (checked) {
      newSelected?.add(id);
    } else {
      newSelected?.delete(id);
    }
    setSelectedRows(newSelected);
  };
  const getStageGradient = (stage) => {
    const gradients = {
      // ─── Positive / forward motion ────────────────────────────────
      "cpl": "bg-gradient-to-br from-blue-50/70 to-background border-blue-100 dark:from-blue-500/10 dark:border-blue-500/20",
      "retainer":
        "bg-gradient-to-br from-emerald-50/70 to-background border-emerald-100 dark:from-emerald-500/10 dark:border-emerald-500/20",
      "hybrid":
        "bg-gradient-to-br from-violet-50/70 to-background border-violet-100 dark:from-violet-500/10 dark:border-violet-500/20",
    };

    return (
      gradients?.[stage?.toLowerCase()] ||
      "bg-gradient-to-br from-background to-muted/20 border-border/50"
    );
  };

  const formatDate = (dateString) => {
    return new Date(dateString)?.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };
  useEffect(() => {
    onSelectionChange(Array.from(selectedRows));
  }, [selectedRows]);

  // The page clears its selection after a bulk delete or update; without
  // this the rows stayed ticked here while the page thought none were.
  useEffect(() => {
    if (!initialSelectedIds.length && selectedRows.size) setSelectedRows(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSelectedIds]);

  const isAllSelected =
    accounts?.length > 0 && selectedRows?.size === accounts?.length;
  const isIndeterminate =
    selectedRows?.size > 0 && selectedRows?.size < accounts?.length;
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

      {/* Last Activity */}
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
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      {/* Table Header with Search and Filters */}
      <div className="p-4 border-b border-border space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">


          <div className="flex items-center gap-2">
            {selectedRows?.size > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  {selectedRows?.size} selected
                </span>
                {canDelete && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onBulkAction("delete", Array.from(selectedRows))
                    }
                  >
                    <Icon name="Trash2" size={16} className="mr-2" />
                    Delete
                  </Button>
                )}
                {canExport && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onBulkAction("export", Array.from(selectedRows))
                    }
                  >
                    <Icon name="Download" size={16} className="mr-2" />
                    Export
                  </Button>
                )}
                {canMassUpdate && (
                  <Button
                    variant="Action"
                    size="sm"
                    onClick={() =>
                      onBulkAction("mass-update", Array.from(selectedRows))
                    }
                  >
                    <Icon name="Edit" size={16} className="mr-2" />
                    Mass Update
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full">
          <thead className="festive-thead/50">
            <tr>
              <th className="w-12 p-4">
                <Checkbox
                  checked={isAllSelected}
                  indeterminate={isIndeterminate}
                  onChange={(e) => handleSelectAll(e?.target?.checked)}
                />
              </th>
              {columns?.map(
                (column) =>
                  visibleColumns?.[column?.key] && (
                    <th
                      key={column?.key}
                      className="text-left p-4 font-medium text-muted-foreground"
                    >
                      {column?.sortable ? (
                        <button
                          onClick={() => handleSort(column?.key)}
                          className="flex items-center space-x-1 hover:text-foreground transition-colors"
                        >
                          <span>{column?.label}</span>
                          {sortConfig?.key === column?.key && (
                            <Icon
                              name={
                                sortConfig?.direction === "asc"
                                  ? "ChevronUp"
                                  : "ChevronDown"
                              }
                              size={16}
                            />
                          )}
                        </button>
                      ) : (
                        column?.label
                      )}
                    </th>
                  ),
              )}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)
            ) : !accounts?.length ? (
              <tr>
                <td colSpan="6">
                  <div className="flex items-center justify-center h-[200px] text-gray-400 text-sm">
                    No Accounts Available
                  </div>
                </td>
              </tr>
            ) : (
              filteredAndSortedData?.map((account) => (
                <tr
                  key={account?.id}
                  className="border-t border-border hover:bg-[color:var(--row-hover)] cursor-pointer transition-colors duration-200"
                  onClick={() => onRowClick(account.id)}
                >
                  <td className="p-4" onClick={(e) => e?.stopPropagation()}>
                    <Checkbox
                      checked={selectedRows?.has(account?.id)}
                      onChange={(e) =>
                        handleSelectRow(account?.id, e?.target?.checked)
                      }
                    />
                  </td>
                  {visibleColumns?.name && (
                    <td className="p-4">
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center">
                          <Icon
                            name="Building2"
                            size={16}
                            className="text-primary"
                          />
                        </div>
                        <div>
                          <div className="font-medium text-foreground">
                            {account?.name}
                          </div>
                          <div className="text-sm text-muted-foreground">
                            {account?.website}
                          </div>
                        </div>
                      </div>
                    </td>
                  )}
                  {visibleColumns?.industry && (
                    <td className="p-4 text-foreground">{account?.industry}</td>
                  )}
                  {visibleColumns?.type && (
                    <td className="p-4">
                      {account?.type ? (
                        <span
                          className={`px-2.5 py-0.5 text-sm font-medium rounded-full ${getTypeColor(
                            account?.type
                          )}`}
                        >
                          {account?.type}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-sm">—</span>
                      )}
                    </td>
                  )}

                  {visibleColumns?.modifiedat && (
                    <td className="p-4 text-foreground">
                      {formatDate(account?.modifiedAt)}
                    </td>
                  )}

                  {visibleColumns?.createdat && (
                    <td className="p-4 text-muted-foreground">
                      {formatDate(account?.createdAt)}
                    </td>
                  )}
                  {visibleColumns?.createdby && (
                    <td className="p-4 text-foreground">
                      <UserPill name={account?.createdByName} />
                    </td>
                  )}
                  {visibleColumns?.actions && (
                    <td className="p-4" onClick={(e) => e?.stopPropagation()}>
                      <div className="flex items-center space-x-1">

                        {canEdit && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => onRowClick(account.id, "view")}
                          >
                            <Icon name="Edit" size={16} />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:bg-red-50"
                            onClick={() =>
                              onBulkAction("delete", [account.id])
                            }
                          >
                            <Icon name="Trash2" size={16} />
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {/* Mobile Card Layout */}
      {/* Mobile Card Layout – CLEAN CRM STYLE */}
      <div className="md:hidden">
        {accounts?.map((account) => (
          <div
            key={account?.id}
            className={`
    mx-3 my-2 p-4 rounded-2xl border
    ${getStageGradient(account?.type)}
    hover:shadow-md
    active:scale-[0.99]
    transition-all duration-200
  `}
          >
            {/* One row for identity, one for the facts. The old card spent
                three rows on a name prefixed with "Account Name:", a gap-5
                indent that forced the name to wrap, and two chips floated on
                their own line — tall and mostly empty. */}
            <div className="flex items-start gap-3">
              <Checkbox
                checked={selectedRows?.has(account?.id)}
                onChange={(e) =>
                  handleSelectRow(account?.id, e?.target?.checked)
                }
                onClick={(e) => e.stopPropagation()}
                className="mt-0.5 shrink-0"
              />

              <div
                className="min-w-0 flex-1"
                onClick={() => onRowClick(account.id)}
              >
                {/* The "Account Name:" prefix is removed — the column it came
                    from is not visible on a card, and it pushed every name on
                    to a second line. */}
                <h4 className="truncate font-semibold leading-tight text-foreground">
                  {account?.name}
                </h4>

                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {account?.type && (
                    <span
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-full ${getTypeColor(
                        account?.type
                      )}`}
                    >
                      {account?.type}
                    </span>
                  )}
                  {account?.createdAt && (
                    <span className="text-[11px] text-muted-foreground">
                      {formatDate(account?.createdAt)}
                    </span>
                  )}
                </div>

                {account?.createdByName && (
                  <div className="mt-2">
                    <UserPill name={account?.createdByName} />
                  </div>
                )}
              </div>

              {canEdit && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  onClick={() => onRowClick(account.id, "edit")}
                  aria-label={`Edit ${account?.name}`}
                >
                  <Icon name="Edit" size={16} />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Pagination */}
      <div className="p-4 border-t border-border">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center space-x-4">
            <Select
              options={pageSizeOptions}
              value={limit}
              onChange={(val) => {
                setLimit(val);
                setPage(1);
              }}
              className="w-32"
            />
            <span className="text-sm text-muted-foreground">
              Showing {Math.min((page - 1) * limit + 1, total)} to{" "}
              {Math.min(page * limit, total)} of {total} results
            </span>
          </div>

          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 1}
              onClick={() => setPage(1)}
            >
              <Icon name="ChevronsLeft" size={16} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page === 1}
              onClick={() => setPage((prev) => prev - 1)}
            >
              <Icon name="ChevronLeft" size={16} />
            </Button>

            <div className="flex items-center space-x-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum;
                if (totalPages <= 5) {
                  pageNum = i + 1;
                } else if (page <= 3) {
                  pageNum = i + 1;
                } else if (page >= totalPages - 2) {
                  pageNum = totalPages - 4 + i;
                } else {
                  pageNum = page - 2 + i;
                }

                return (
                  <Button
                    key={pageNum}
                    variant={page === pageNum ? "default" : "outline"}
                    size="sm"
                    onClick={() => setPage(pageNum)}
                    className="w-8 h-8"
                  >
                    {pageNum}
                  </Button>
                );
              })}
            </div>

            <Button
              variant="outline"
              size="sm"
              disabled={page === totalPages}
              onClick={() => setPage((prev) => prev + 1)}
            >
              <Icon name="ChevronRight" size={16} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page === totalPages}
              onClick={() => setPage(totalPages)}
            >
              <Icon name="ChevronsRight" size={16} />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AccountsTable;
