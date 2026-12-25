import React, { useEffect, useState } from "react";
import MassUpdateForm from "components/MassUpdateForm";
import Icon from "../../../components/AppIcon";
import Button from "../../../components/ui/Button";
import Select from "../../../components/ui/Select";
import Input from "components/ui/Input";
import toast from "react-hot-toast";
import Avatar from "react-avatar";
import ReactSelect from "react-select";
import makeAnimated from "react-select/animated";
import {
  createMeetingStream,
  meetingStreamById,
} from "services/meeting.service";
import { useUsers } from "hooks/useUsers";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMetaData } from "hooks/useMetaData";
import { useTeams } from "hooks/useTeams";
import { useLeads } from "hooks/useLeads";
import { useAccounts } from "hooks/useAccounts";
import { ParentSelectorModal } from "components/ParentSelectorModal";
import { canEditRecord, isAdminUser } from "utils/permissions";

import { selectStyles } from "utils/reactSelectTheme";
import { espoToLocalInput, localInputToEspoUtc, parseEspoUtc } from "utils/espoDate";
import RemindersEditor from "./RemindersEditor";
import { normaliseReminders, offsetLabel } from "components/meetingReminders/reminderOptions";
// Field-row chrome shared with the leads, account and task drawers: a coloured
// icon tile, the label above and the value below, so every drawer reads alike.
const INLINE_TONES = {
  violet: "bg-violet-50 text-violet-600 ring-violet-200/70",
  sky: "bg-sky-50 text-sky-600 ring-sky-200/70",
  emerald: "bg-emerald-50 text-emerald-600 ring-emerald-200/70",
  amber: "bg-amber-50 text-amber-600 ring-amber-200/70",
  indigo: "bg-indigo-50 text-indigo-600 ring-indigo-200/70",
  teal: "bg-teal-50 text-teal-600 ring-teal-200/70",
  rose: "bg-rose-50 text-rose-600 ring-rose-200/70",
};

const FieldIcon = ({ name, tone = "violet" }) => (
  <span
    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${INLINE_TONES[tone] || INLINE_TONES.violet}`}
  >
    <Icon name={name} size={18} />
  </span>
);

const FieldRow = ({ icon, tone, label, children, className = "" }) => (
  <div className={`flex min-w-0 items-start gap-3 ${className}`}>
    <FieldIcon name={icon} tone={tone} />

    <div className="min-w-0 flex-1">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="mt-0.5">{children}</div>
    </div>
  </div>
);

// Section card + heading, so every tab's cards stay consistent.
const SectionCard = ({ icon, title, children }) => (
  <div className="border border-border rounded-xl p-4 sm:p-6">
    <h3 className="flex items-center gap-2 text-base font-semibold text-foreground mb-6">
      <Icon name={icon} size={17} className="text-primary" />
      {title}
    </h3>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">{children}</div>
  </div>
);

const Pill = ({ className = "", children }) => (
  <span
    className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium ${className}`}
  >
    {children}
  </span>
);

// "15m" / "1h" / "1d" → seconds
const durationLabelToSeconds = (label) => {
  if (!label) return 0;
  const m = String(label).match(/^(\d+)([mhd])$/);
  if (!m) return 0;
  const n = Number(m[1]);
  if (m[2] === "m") return n * 60;
  if (m[2] === "h") return n * 3600;
  if (m[2] === "d") return n * 86400;
  return 0;
};

// Seconds → matching DURATION_OPTIONS label, or "" if none matches.
const secondsToDurationLabel = (seconds) => {
  const map = {
    900: "15m",
    1800: "30m",
    3600: "1h",
    7200: "2h",
    10800: "3h",
    86400: "1d",
  };
  return map[Number(seconds)] || "";
};

// "YYYY-MM-DDTHH:MM" + seconds → new "YYYY-MM-DDTHH:MM" (datetime-local format)
const addSecondsToDateTimeLocal = (startDateTimeLocal, seconds) => {
  if (!startDateTimeLocal || !seconds) return "";
  const start = new Date(startDateTimeLocal);
  if (isNaN(start.getTime())) return "";
  const end = new Date(start.getTime() + seconds * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`;
};

const DealDrawer = ({
  deal,
  selectedIds = [],
  isOpen,
  onClose,
  mode,
  onCreate,
  onUpdate,
  onBulkUpdate,
  onDelete,
  // Opened from somewhere else (e.g. a lead's drawer): `prefill` seeds the
  // add form, `contextLead` ({ id, name }) makes sure that lead shows in the
  // parent and attendee pickers even if it is not in their first page, and
  // `lockParent` keeps the parent fixed to it.
  prefill = null,
  contextLead = null,
  lockParent = false,
}) => {
  const [activeTab, setActiveTab] = useState("overview");
  const [isEditing, setIsEditing] = useState(false);
  const [showActivityForm, setActivityForm] = useState(false);
  const [activityText, setActivityText] = useState("");
  const [postingActivity, setPostingActivity] = useState(false);
  const [limit, setLimit] = useState(20);
  const [page, setPage] = useState(1);
  const [showParentModal, setShowParentModal] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    assignedUserId: "",
    teamId: "",
    status: "",
    priority: "",
    duration: "",
    startDate: "",
    dueDate: "",
    description: "",
    parentName: "",
    parentType: "",
    attendeeUsers: [],
    attendeeLeads: [],
    reminders: [],
  });
  const queryClient = useQueryClient();
  const animatedComponents = makeAnimated();
  useEffect(() => {
    if (mode === "add") {
      setFormData({
        name: "",
        assignedUserId: "",
        teamId: "",
        status: "Planned",
        priority: "",
        duration: "",
        startDate: "",
        dueDate: "",
        joinUrl: "",
        description: "",
        parentName: "", // Account | Lead | Contact (TYPE)
        parentType: "", // record ID
        attendeeUsers: [],
        attendeeLeads: [],
        reminders: [],
        ...(prefill || {}),
      });
    } else if (deal) {
      setFormData({
        name: deal.name || "",
        assignedUserId: deal.assignedUserId || "",
        teamId: deal.teamId || "",
        status: deal.status || "",
        priority: deal.priority || "",
        // Map the stored duration (seconds) back to a preset label if it
        // matches one — otherwise leave empty and let the user pick.
        duration: secondsToDurationLabel(deal.duration),
        // Stored in UTC; the form works in local time.
        startDate: espoToLocalInput(deal.dateStart),
        dueDate: espoToLocalInput(deal.dateEnd),
        joinUrl: deal.joinUrl || "",
        description: deal.description || "",
        parentName: deal.parentType || "",
        parentType: deal.parentId || "",
        attendeeUsers: (deal.usersIds || []).map((id) => ({
          value: id,
          label: deal.usersNames?.[id] || "Unknown",
        })),
        attendeeLeads: deal.attendeesLeadsIds || [],
        reminders: normaliseReminders(deal.reminders),
      });
    }
  }, [deal, mode, prefill]);
  const currentUserId = JSON.parse(localStorage.getItem("login_object"))?.id;

  const canEditDeal = (deal) =>
    // Admins edit everything, as the server allows. Everyone else keeps the
    // stricter rule: only records assigned to them, on top of the ACL.
    isAdminUser() ||
    (canEditRecord("Meeting", deal) &&
      deal?.assignedUserId === currentUserId);
  const { data: streamData } = useQuery({
    queryKey: ["meetingStream", deal?.id],
    queryFn: () => meetingStreamById(deal.id),
    enabled: isOpen && !!deal?.id,
  });
  // mass update
  const { data: usersData } = useUsers();
  const users = usersData?.list || [];
  const isMassUpdate = mode === "mass-update";
  const mockStream = streamData?.list || [];
  // Mass update keeps its own values, apart from formData, so nothing from a
  // record viewed earlier rides along. Empty means "leave as it is".
  const EMPTY_MASS = { status: "", assignedUserId: "", dateStart: "", dateEnd: "" };
  const [massValues, setMassValues] = useState(EMPTY_MASS);
  useEffect(() => {
    if (mode === "mass-update") setMassValues(EMPTY_MASS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  const setMassValue = (field, value) =>
    setMassValues((prev) => ({ ...prev, [field]: value || "" }));
  const { data: teamData } = useTeams();
  const { data: accountData } = useAccounts({ limit, page });
  const { data: leadsData } = useLeads();
  const team = teamData?.list || [];
  const acc = accountData?.list || [];
  const lead = leadsData?.list || [];
  const STATUS_OPTIONS = [
    { value: "Planned", label: "Planned" },
    { value: "Held", label: "Held" },
    { value: "Not Held", label: "Not Held" },
  ];
  const Parent_OPTIONS = [
    { value: "Account", label: "Account" },
    { value: "Lead", label: "Lead" },
  ];
  const DURATION_OPTIONS = [
    { value: "15m", label: "15m" },
    { value: "30m", label: "30m" },
    { value: "1h", label: "1h" },
    { value: "2h", label: "2h" },
    { value: "3h", label: "3h" },
    { value: "1d", label: "1d" },
  ];

  // EspoCRM date-times are UTC; shown in local time, with the time of day —
  // for a meeting the time is the point.
  const formatDate = (date) => {
    const parsed = parseEspoUtc(date);
    if (!parsed) return "—";
    return parsed.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const getStageColor = (stage) => {
    const colors = {
      Planned: "bg-blue-100 text-blue-800",
      "Not Held": "bg-red-100 text-red-800",
      Held: "bg-green-100 text-green-800",
    };
    return colors?.[stage] || "bg-gray-100 text-gray-800";
  };

  const tabs = [
    { id: "overview", label: "Overview", icon: "Eye" },
    { id: "AssignedUsers", label: "Assigned User", icon: "Users" },
    { id: "stream", label: "Stream", icon: "Calendar" },
  ];

  const getActivityIcon = (type) => {
    switch (type) {
      case "Post":
        return "MessageSquare";
      case "Update":
        return "RefreshCcw";
      case "Assign":
        return "UserPlus";
      case "Create":
        return "PlusCircle";
      default:
        return "Activity";
    }
  };

  const getActivityIconColor = (type) => {
    switch (type) {
      case "Post":
        return "text-indigo-600";
      case "Update":
        return "text-blue-600";
      case "Assign":
        return "text-purple-600";
      case "Create":
        return "text-green-600";
      default:
        return "text-gray-500";
    }
  };
  const getStatusColor = (status) => {
    switch (status) {
      case "Not Started":
        return "bg-gray-100 text-gray-700";
      case "Started":
        return "bg-blue-100 text-blue-700";
      case "Completed":
        return "bg-green-100 text-green-700";
      case "Cancelled":
        return "bg-red-100 text-red-700";
      case "Deferred":
        return "bg-yellow-100 text-yellow-700";
      default:
        return "bg-gray-100 text-gray-700";
    }
  };

  const getActivityMessage = (activity) => {
    const { type, post, data, createdByName } = activity;

    if (type === "Post") {
      return post;
    }

    if (type === "Assign") {
      return `Assigned to ${data?.assignedUserName}`;
    }

    if (type === "Create") {
      return "Lead was created";
    }

    if (type === "Update") {
      if (data?.value) {
        return `Status updated to ${data.value}`;
      }
      return "Lead updated";
    }

    return "Activity updated";
  };

  const handleChange = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name?.trim()) {
      toast.error("Meeting name is required");
      return;
    }
    const allUserIds = [
      formData.assignedUserId,
      ...(formData.attendeeUsers?.map((u) => u.value) || []),
    ].filter(Boolean);

    const uniqueUserIds = [...new Set(allUserIds)];
    const payload = {
      name: formData.name.trim(),
      // Meeting statuses are Planned / Held / Not Held. "Not Started" (a Task
      // status) and `priority` (not a Meeting field) were sent here before.
      status: formData.status || "Planned",

      assignedUserId: formData.assignedUserId || null,

      // ✅ TASK expects ARRAY
      teamsIds: formData.teamId ? [formData.teamId] : [],

      // ✅ DATE FORMAT (EspoCRM Task)
      dateStart: toEspoDateTime(formData.startDate),
      dateEnd: toEspoDateTime(formData.dueDate),

      description: formData.description || "",
      joinUrl: formData.joinUrl || "",

      // ✅ CORRECT parent mapping
      parentType: formData.parentName || null, // Account
      parentId: formData.parentType || null, // record ID
      usersIds: uniqueUserIds,
      usersColumns: uniqueUserIds.reduce((acc, id) => {
        acc[id] = { status: "Accepted" }; // 🔥 default status
        return acc;
      }, {}),
      // attendeesContactsIds: formData.attendeeContacts || [],
      attendeesLeadsIds: formData.attendeeLeads || [],
      // [{ type: "Popup" | "Email", seconds-before-start }], as EspoCRM stores it.
      reminders: normaliseReminders(formData.reminders),
    };

    try {
      if (mode === "add") {
        // ✅ CREATE
        await onCreate(payload);
      } else {
        // ✅ UPDATE (id MUST be passed)
        await onUpdate(deal.id, payload);
        queryClient.invalidateQueries(["meeting", deal.id]);
        queryClient.invalidateQueries(["meetings"]);
      }

      onClose();
    } catch (err) {
      console.error("Meeting save failed", err);
      toast.error(mode === "add" ? "Meeting could not be created" : "Meeting could not be updated");
    }
  };
  const handleBulkUpdate = async (e) => {
    e.preventDefault();

    const payload = {};
    if (massValues.status) payload.status = massValues.status;
    if (massValues.assignedUserId) payload.assignedUserId = massValues.assignedUserId;
    if (massValues.dateStart) payload.dateStart = toEspoDateTime(massValues.dateStart);
    if (massValues.dateEnd) payload.dateEnd = toEspoDateTime(massValues.dateEnd);

    if (!selectedIds.length) {
      toast.error("Select meetings in the table first");
      return;
    }
    if (!Object.keys(payload).length) {
      toast.error("Choose at least one thing to change");
      return;
    }

    onBulkUpdate(payload);
    onClose();
  };

  // activity operation -------
  const handleDelete = async (e, activity) => {
    e.stopPropagation();
    const ok = window.confirm(`Delete Activity ${activity?.createdByName}?`);
    if (!ok) return;
    await onDelete(activity.id); // 👈 parent ko bol rahe ho
  };

  const handlePostActivity = async (e) => {
    e.preventDefault();

    if (!activityText.trim()) {
      toast.error("Comment cannot be empty");
      return;
    }

    try {
      setPostingActivity(true);

      const payload = {
        post: activityText,
        parentId: deal.id, // 👈 ID PAYLOAD me
        parentType: "Meeting", // 👈 MUST
        type: "Post",
        isInternal: false,
        attachmentsIds: [],
      };

      await createMeetingStream(payload);
      queryClient.invalidateQueries(["meetingStream", deal.id]);

      setActivityText("");
      setActivityForm(false);

      toast.success("Activity posted");
    } catch (err) {
      console.error(err);
      toast.error("Failed to post activity");
    } finally {
      setPostingActivity(false);
    }
  };

  const userOptions = users
    ?.filter((u) => u?.isActive) // ✅ only active users
    ?.map((u) => ({
      value: u.id,
      label: u.name || u.userName,
    }));
  const teamOptions = team?.map((t) => ({
    value: t.id,
    label: t.name,
  }));
  const leadOptions = (lead || []).map((l) => ({
    value: l.id,
    label: l.name,
  }));
  if (contextLead?.id && !leadOptions.some((o) => o.value === contextLead.id)) {
    leadOptions.unshift({ value: contextLead.id, label: contextLead.name || "Lead" });
  }

  const showForm = mode === "add" || isEditing;
  const handleSelectChange = (name, value) => {
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };
  // Form value (local time) → UTC, which is what EspoCRM stores. Sending the
  // local value as-is put meetings 5½ hours late in EspoCRM's own calendar,
  // reminders and invitations.
  const toEspoDateTime = (value) => localInputToEspoUtc(value);
  const createStream = async () => {
    //post activity
    setActivityForm(true);
  };

  const formatDuration = (seconds) => {
    if (!seconds || seconds <= 0) return "—";

    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);

    if (hrs && mins) return `${hrs}h ${mins}m`;
    if (hrs) return `${hrs}h`;
    return `${mins}m`;
  };

  const getParentTypeOptions = () => {
    let options = [];

    if (formData.parentName === "Account") {
      options =
        accountData?.list?.map((item) => ({
          value: item.id,
          label: item.name,
        })) || [];

      // 🔥 add load more
      if (hasMoreAccounts) {
        options.push({
          value: "__load_more__",
          label: "🔍 Load More Accounts...",
        });
      }
    }

    if (formData.parentName === "Lead") {
      options =
        leadsData?.list?.map((item) => ({
          value: item.id,
          label: item.name,
        })) || [];

      if (
        contextLead?.id &&
        formData.parentType === contextLead.id &&
        !options.some((o) => o.value === contextLead.id)
      ) {
        options.unshift({ value: contextLead.id, label: contextLead.name || "Lead" });
      }

      // 🔥 add load more
      if (hasMoreLeads) {
        options.push({
          value: "__load_more__",
          label: "🔍 Load More Leads...",
        });
      }
    }

    return options;
  };
  const hasMoreAccounts =
    accountData?.total > page * limit;

  const hasMoreLeads =
    leadsData?.total > page * limit;
  useEffect(() => {
    if (!isOpen) {
      setIsEditing(false);
      setActiveTab("overview");
    }
  }, [isOpen]);
  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div className="fixed inset-0 bg-black/50 z-40" onClick={onClose} />
      )}
      {/* Drawer */}
      <div
        className={`
          fixed top-0 right-0 h-full w-full max-w-2xl bg-background border-l border-border z-50
          transform transition-transform duration-300 ease-out
          ${isOpen ? "translate-x-0" : "translate-x-full"}
        `}
      >
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-border">
            <div className="flex items-center space-x-3">
              <h2 className="text-xl font-semibold text-foreground">
                {isMassUpdate
                  ? "Mass Update Meeting"
                  : mode === "add"
                    ? "New Meeting"
                    : isEditing
                      ? "Edit Meeting"
                      : deal?.name}
              </h2>
              <span
                className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${getStageColor(
                  deal?.status,
                )}`}
              >
                {deal?.status}
              </span>
            </div>
            <div className="flex items-center space-x-2">
              {!isMassUpdate && canEditDeal(deal)&&(
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (isEditing) {
                      setIsEditing(false); // reset on cancel
                    }
                    setIsEditing(!isEditing);
                  }}
                >
                  <Icon name="Edit" size={16} className="mr-1" />
                  {isEditing ? "Cancel" : "Edit"}
                </Button>
              )}

              <Button variant="ghost" size="icon" onClick={onClose}>
                <Icon name="X" size={20} />
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {showForm && (
              <div className="p-6">
                {/* Lead Form Here */}
                <form onSubmit={handleSubmit} className="space-y-6">
                  {/* ================= Overview ================= */}
                  <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                    {/* Name */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Input
                        label="Name *"
                        value={formData.name || ""}
                        onChange={(e) => handleChange("name", e.target.value)}
                      />
                    </div>
                  </div>

                  {/* ================= Assigned User ================= */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                      <Select
                        label="Assigned User"
                        value={formData.assignedUserId || ""}
                        options={userOptions} // 👉 later API se users
                        onChange={(value) =>
                          handleSelectChange("assignedUserId", value)
                        }
                      />
                    </div>
                    <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                      <Select
                        label="Teams"
                        value={formData.teamId || ""}
                        options={teamOptions} // 👉 later API se teams
                        onChange={(value) =>
                          handleSelectChange("teamId", value)
                        }
                      />
                    </div>
                  </div>

                  {/* ================= Details ================= */}
                  <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                    <h3 className="font-medium text-foreground">Details</h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Select
                        label="Status"
                        value={formData.status || "Planned"}
                        options={STATUS_OPTIONS}
                        onChange={(value) => handleChange("status", value)}
                      />

                      <Select
                        label="Duration"
                        value={formData.duration || ""}
                        options={DURATION_OPTIONS}
                        onChange={(value) =>
                          setFormData((prev) => {
                            const seconds = durationLabelToSeconds(value);
                            const newDueDate = addSecondsToDateTimeLocal(
                              prev.startDate,
                              seconds
                            );
                            return {
                              ...prev,
                              duration: value,
                              // Only overwrite dueDate when we have something
                              // valid to compute (start date + a known duration).
                              dueDate: newDueDate || prev.dueDate,
                            };
                          })
                        }
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <Input
                          type="datetime-local"
                          label="Start Date"
                          value={formData.startDate || ""}
                          onChange={(e) =>
                            setFormData((prev) => {
                              const newStart = e.target.value;
                              // If a duration is set, keep dueDate in sync.
                              const seconds = durationLabelToSeconds(prev.duration);
                              return {
                                ...prev,
                                startDate: newStart,
                                dueDate: seconds
                                  ? addSecondsToDateTimeLocal(newStart, seconds)
                                  : prev.dueDate,
                              };
                            })
                          }
                        />
                      </div>
                      <div>
                        <Input
                          type="datetime-local"
                          label="Due Date"
                          value={formData.dueDate || ""}
                          onChange={(e) =>
                            handleChange("dueDate", e.target.value)
                          }
                        />
                      </div>
                    </div>
                    <RemindersEditor
                      value={formData.reminders || []}
                      onChange={(list) => handleChange("reminders", list)}
                    />

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Select
                        label="Parent Name"
                        value={formData.parentName || ""}
                        options={Parent_OPTIONS}
                        disabled={lockParent}
                        onChange={(value) => {
                          handleChange("parentName", value);
                          handleChange("parentType", ""); // reset child dropdown
                        }}
                      />
                      <Select
                        label="Parent Type"
                        value={formData.parentType || ""}
                        options={getParentTypeOptions()}
                        disabled={lockParent}
                        onChange={(value) => {
                          if (value === "__load_more__") {
                            setShowParentModal(true); // 🔥 open modal
                          } else {
                            handleChange("parentType", value);
                          }
                        }}
                      />
                    </div>

                    <div className="col-span-2">
                      <textarea
                        className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                        label="Description"
                        rows={4}
                        value={formData.description || ""}
                        placeholder="Description"
                        onChange={(e) =>
                          handleChange("description", e.target.value)
                        }
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        type="text"
                        label="Meeting Link"
                        value={formData.joinUrl || ""}
                        onChange={(e) =>
                          handleChange("joinUrl", e.target.value)
                        }
                      />
                    </div>
                  </div>

                  {/* ================= Details ================= */}
                  <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                    <h3 className="font-medium text-foreground">Attendees</h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="flex flex-col gap-y-1">
                        <label className="text-sm font-medium">User</label>
                        <ReactSelect
                          styles={selectStyles}
                          label="eeee"
                          isMulti
                          closeMenuOnSelect={false}
                          components={animatedComponents}
                          options={userOptions}
                          value={formData.attendeeUsers}
                          onChange={(value) =>
                            handleChange("attendeeUsers", value)
                          }
                          placeholder="Search users..."
                          classNamePrefix="react-select"
                          styles={{
                            control: (base, state) => ({
                              ...base,
                              minHeight: "42px",
                              borderColor: state.isFocused
                                ? "#a3d9a5"
                                : "#a3d9a5",
                              boxShadow: "none",
                              "&:hover": { borderColor: "#6366f1" },
                            }),
                            multiValue: (base) => ({
                              ...base,
                              backgroundColor: "#EEF2FF",
                            }),
                            multiValueLabel: (base) => ({
                              ...base,
                              color: "#000",
                              fontWeight: 500,
                            }),
                            multiValueRemove: (base) => ({
                              ...base,
                              color: "#e8a8a0",
                              ":hover": {
                                backgroundColor: "#e8a8a0",
                                color: "#fff",
                              },
                            }),
                          }}
                        />
                      </div>
                      <Select
                        label="Leads"
                        value={formData.attendeeLeads}
                        options={leadOptions}
                        isMulti
                        multiple
                        isSearchable
                        placeholder="Search leads..."
                        onChange={(value) =>
                          handleChange("attendeeLeads", value)
                        }
                      />
                    </div>
                  </div>

                  {/* ================= Actions ================= */}
                  <div className="flex justify-end gap-3">
                    <Button type="submit">Save Meeting</Button>
                  </div>
                </form>
              </div>
            )}
            {mode !== "add" && deal && !isEditing && (
              <>
                {/* Tabs */}
                <div className="flex items-center space-x-1 p-4 border-b border-border">
                  {tabs?.map((tab) => (
                    <button
                      key={tab?.id}
                      onClick={() => setActiveTab(tab?.id)}
                      className={`
                  flex items-center space-x-2 px-3 py-2 text-sm font-medium rounded-lg transition-smooth
                  ${activeTab === tab?.id
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                        }
                `}
                    >
                      <Icon name={tab?.icon} size={16} />
                      <span>{tab?.label}</span>
                    </button>
                  ))}
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6">
                  {activeTab === "overview" && (
                    <div className="space-y-6">
                      {/* ================= Overview ================= */}
                      <SectionCard icon="CalendarDays" title="Overview">
                        {/* Name */}
                        <FieldRow icon="CalendarDays" tone="violet" label="Name">
                          <p className="text-foreground font-medium break-words">
                            {deal?.name || "None"}
                          </p>
                        </FieldRow>

                        {/* Parent */}
                        <FieldRow icon="Link2" tone="sky" label="Parent Name">
                          <p
                            className={
                              deal?.parentName
                                ? "text-primary font-medium break-words"
                                : "text-foreground font-medium"
                            }
                          >
                            {deal?.parentName || "None"}
                          </p>
                        </FieldRow>

                        {/* Status */}
                        <FieldRow icon="CircleDot" tone="emerald" label="Status">
                          {deal?.status ? (
                            <Pill className={getStageColor(deal.status)}>
                              {deal.status}
                            </Pill>
                          ) : (
                            <p className="text-foreground font-medium">None</p>
                          )}
                        </FieldRow>

                        {/* Duration */}
                        <FieldRow icon="Timer" tone="amber" label="Duration">
                          <p className="text-foreground font-medium">
                            {formatDuration(deal?.duration) || "None"}
                          </p>
                        </FieldRow>

                        {/* Reminders */}
                        <FieldRow icon="BellRing" tone="rose" label="Reminders">
                          {normaliseReminders(deal?.reminders).length ? (
                            <div className="flex flex-wrap gap-1.5">
                              {normaliseReminders(deal.reminders).map((r, i) => (
                                <Pill key={i} className="bg-muted text-foreground">
                                  {r.type} · {offsetLabel(r.seconds)}
                                </Pill>
                              ))}
                            </div>
                          ) : (
                            <p className="text-foreground font-medium">None</p>
                          )}
                        </FieldRow>

                        {/* Date Start */}
                        <FieldRow icon="CalendarClock" tone="indigo" label="Date Start">
                          <p className="text-foreground font-medium">
                            {deal?.dateStart ? formatDate(deal.dateStart) : "None"}
                          </p>
                        </FieldRow>

                        {/* Date Complete */}
                        <FieldRow icon="CalendarCheck" tone="teal" label="Date Complete">
                          <p className="text-foreground font-medium">
                            {deal?.dateEnd ? formatDate(deal.dateEnd) : "None"}
                          </p>
                        </FieldRow>
                      </SectionCard>

                      {/* ================= Details ================= */}
                      <SectionCard icon="SlidersHorizontal" title="Details">
                        {/* Created By */}
                        <FieldRow icon="UserRound" tone="violet" label="Created By">
                          <p className="text-foreground font-medium">
                            {deal?.createdByName || "None"}
                          </p>
                        </FieldRow>

                        {/* Created At */}
                        <FieldRow icon="CalendarPlus" tone="emerald" label="Created At">
                          <p className="text-foreground font-medium">
                            {deal?.createdAt ? formatDate(deal.createdAt) : "None"}
                          </p>
                        </FieldRow>

                        {/* Description */}
                        <FieldRow
                          icon="NotepadText"
                          tone="indigo"
                          label="Description"
                          className="md:col-span-2"
                        >
                          <p className="text-foreground leading-relaxed whitespace-pre-line break-words">
                            {deal?.description || "None"}
                          </p>
                        </FieldRow>

                        {/* Meeting link */}
                        <FieldRow
                          icon="Video"
                          tone="rose"
                          label="Meeting Link"
                          className="md:col-span-2"
                        >
                          <div className="mt-1 flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 p-2">
                            {deal?.joinUrl ? (
                              <a
                                href={deal.joinUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="truncate text-sm text-primary hover:underline"
                              >
                                {deal.joinUrl}
                              </a>
                            ) : (
                              <p className="truncate text-sm text-muted-foreground">
                                No link added
                              </p>
                            )}

                            {deal?.joinUrl && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(deal.joinUrl);
                                  toast.success("Link copied!");
                                }}
                                aria-label="Copy meeting link"
                                title="Copy meeting link"
                                className="shrink-0 text-muted-foreground transition hover:text-primary"
                              >
                                <Icon name="Copy" size={18} />
                              </button>
                            )}
                          </div>
                        </FieldRow>
                      </SectionCard>
                    </div>
                  )}

                  {activeTab === "AssignedUsers" && (
                    <div className="space-y-6">
                      {/* ================= Assigned User ================= */}
                      <SectionCard icon="Users" title="Assigned User">
                        {/* Assigned User */}
                        <FieldRow icon="UserCheck" tone="violet" label="Assigned User">
                          <p className="text-foreground font-medium">
                            {deal?.assignedUserName || "None"}
                          </p>
                        </FieldRow>

                        {/* Followers */}
                        <FieldRow icon="UserPlus" tone="sky" label="Followers">
                          {deal?.followersNames &&
                            Object.keys(deal.followersNames).length ? (
                            <div className="flex flex-wrap gap-1.5">
                              {Object.entries(deal.followersNames).map(
                                ([id, name]) => (
                                  <Pill key={id} className="bg-sky-50 text-sky-700">
                                    {name}
                                  </Pill>
                                ),
                              )}
                            </div>
                          ) : (
                            <p className="text-foreground font-medium">None</p>
                          )}
                        </FieldRow>

                        {/* Attendees */}
                        <FieldRow
                          icon="Users"
                          tone="teal"
                          label="Attendees"
                          className="md:col-span-2"
                        >
                          {deal?.usersNames &&
                            Object.keys(deal.usersNames).length ? (
                            <div className="mt-2 flex flex-wrap gap-3">
                              {Object.entries(deal.usersNames).map(([id, name]) => {
                                const status = deal?.usersColumns?.[id]?.status;

                                const statusConfig = {
                                  Accepted: { dot: "bg-emerald-500" },
                                  Declined: { dot: "bg-rose-500" },
                                  Tentative: { dot: "bg-amber-500" },
                                  "Needs Action": { dot: "bg-gray-400" },
                                };

                                const config =
                                  statusConfig[status] ||
                                  statusConfig["Needs Action"];

                                return (
                                  <div
                                    key={id}
                                    className="flex items-center gap-3 rounded-xl border border-border bg-background px-3 py-2 shadow-sm transition-all duration-200 hover:shadow-md"
                                  >
                                    <Avatar
                                      name={name}
                                      size="32"
                                      round
                                      textSizeRatio={2}
                                      className="!text-sm"
                                    />

                                    <div className="flex flex-col">
                                      <span className="text-sm font-semibold leading-tight text-foreground">
                                        {name}
                                      </span>

                                      <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                                        <span
                                          className={`h-2 w-2 rounded-full ${config.dot}`}
                                        />
                                        {status || "No Response"}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-foreground font-medium">None</p>
                          )}
                        </FieldRow>
                      </SectionCard>

                      {/* ================= Audit Information ================= */}
                      <SectionCard icon="History" title="Audit Information">
                        {/* Teams */}
                        <FieldRow
                          icon="Users"
                          tone="teal"
                          label="Teams"
                          className="md:col-span-2"
                        >
                          {deal?.teamsNames &&
                            Object.keys(deal.teamsNames).length ? (
                            <div className="flex flex-wrap gap-1.5">
                              {Object.entries(deal.teamsNames).map(([id, name]) => (
                                <Pill key={id} className="bg-teal-50 text-teal-700">
                                  {name}
                                </Pill>
                              ))}
                            </div>
                          ) : (
                            <p className="text-foreground font-medium">None</p>
                          )}
                        </FieldRow>

                        {/* Created */}
                        <FieldRow icon="CalendarPlus" tone="emerald" label="Created">
                          <p className="text-foreground font-medium">
                            {deal?.createdAt ? formatDate(deal.createdAt) : "None"}
                          </p>
                          {deal?.createdByName && (
                            <p className="text-sm text-muted-foreground">
                              by {deal.createdByName}
                            </p>
                          )}
                        </FieldRow>

                        {/* Modified */}
                        <FieldRow icon="CalendarClock" tone="amber" label="Last Modified">
                          <p className="text-foreground font-medium">
                            {deal?.modifiedAt ? formatDate(deal.modifiedAt) : "None"}
                          </p>
                          {deal?.modifiedByName && (
                            <p className="text-sm text-muted-foreground">
                              by {deal.modifiedByName}
                            </p>
                          )}
                        </FieldRow>
                      </SectionCard>
                    </div>
                  )}

                  {activeTab === "stream" && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-lg font-medium text-foreground">
                          Recent Activities
                        </h3>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={createStream}
                        >
                          <Icon name="Plus" size={16} className="mr-1" />
                          Add Stream
                        </Button>
                      </div>
                      <div className="space-y-4">
                        {/* add activity form */}
                        {showActivityForm && (
                          <form onSubmit={handlePostActivity}>
                            <textarea
                              className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                              label="Activity"
                              rows={4}
                              placeholder="Write Your Comment Here..."
                              value={activityText}
                              onChange={(e) => setActivityText(e.target.value)}
                            />
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setActivityForm(false);
                                  setActivityText("");
                                }}
                              >
                                Cancel
                                <Icon
                                  name="XCircle"
                                  size={16}
                                  className="mr-1"
                                />
                              </Button>

                              <Button
                                type="submit"
                                size="sm"
                                disabled={postingActivity}
                              >
                                Post
                                <Icon name="Send" size={16} className="mr-1" />
                              </Button>
                            </div>
                          </form>
                        )}
                        {mockStream?.map((stream) => (
                          <div
                            key={stream.id}
                            className="flex space-x-3 p-4 bg-muted/30 rounded-lg"
                          >
                            {/* AVATAR */}
                            <Avatar
                              name={stream.createdByName || "System"}
                              size="36"
                              round
                              textSizeRatio={2}
                              color={
                                stream.createdById === "system"
                                  ? "#9CA3AF"
                                  : undefined
                              }
                            />

                            {/* CONTENT */}
                            <div className="flex-1">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center space-x-2">
                                  <h4 className="font-medium text-foreground">
                                    {stream.createdByName || "System"}
                                  </h4>

                                  <Icon
                                    name={getActivityIcon(stream.type)}
                                    size={14}
                                    className={getActivityIconColor(
                                      stream.type,
                                    )}
                                  />

                                  <span className="text-xs text-muted-foreground">
                                    {stream.type}
                                  </span>
                                </div>

                                <span className="text-xs text-muted-foreground">
                                  {formatDate(stream.createdAt)}
                                </span>
                                <div
                                  className={`flex items-center space-x-1 transition-opacity`}
                                >
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    // onClick={(e) =>
                                    //   handleQuickAction(e, "edit", deal)
                                    // }
                                    className="h-8 w-8"
                                  >
                                    <Icon name="Edit" size={14} />
                                  </Button>

                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={(e) => handleDelete(e, stream)}
                                    className="h-8 w-8 text-destructive hover:text-destructive"
                                  >
                                    <Icon name="Trash2" size={14} />
                                  </Button>
                                </div>
                              </div>

                              {/* MESSAGE */}
                              <p className="text-sm text-muted-foreground mt-1">
                                {getActivityMessage(stream)}
                              </p>

                              {/* STATUS BADGE */}
                              {stream?.data?.value && (
                                <span
                                  className={`inline-block mt-2 px-2 py-0.5 text-xs rounded-full ${getStatusColor(
                                    stream.data.value,
                                  )}`}
                                >
                                  {stream.data.value}
                                </span>
                              )}

                              {stream?.data?.statusValue && (
                                <span
                                  className={`inline-block mt-2 px-2 py-0.5 text-xs rounded-full ${getStatusColor(
                                    stream.data.statusValue,
                                  )}`}
                                >
                                  {stream.data.statusValue}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {isMassUpdate && (
              <MassUpdateForm
                count={selectedIds.length}
                noun={{ one: "meeting", many: "meetings" }}
                values={massValues}
                onChange={setMassValue}
                onReset={() => setMassValues(EMPTY_MASS)}
                onSubmit={handleBulkUpdate}
                onCancel={onClose}
                fields={[
                  { key: "status", label: "Status", icon: "CircleDot", hint: "Planned, held, not held", options: STATUS_OPTIONS },
                  { key: "assignedUserId", label: "Assigned User", icon: "UserCheck", hint: "Who owns them", options: userOptions },
                  { key: "dateStart", label: "Start", icon: "CalendarClock", hint: "Same start time for all", type: "datetime" },
                  { key: "dateEnd", label: "End", icon: "CalendarCheck", hint: "Same end time for all", type: "datetime" },
                ]}
              />
            )}
          </div>
        </div>
        <ParentSelectorModal
          open={showParentModal}
          type={formData.parentName} // Account / Lead
          onClose={() => setShowParentModal(false)}
          onSelect={(item) => {
            handleChange("parentType", item.id);
            handleChange("parentLabel", item.name); // 👈 UI ke liye important
          }}
        />
      </div>
    </>
  );
};

export default DealDrawer;
