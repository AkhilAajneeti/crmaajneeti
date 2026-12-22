import React, { useEffect, useState } from "react";
import Icon from "../../../components/AppIcon";
import Button from "../../../components/ui/Button";
import Select from "../../../components/ui/Select";
import Input from "components/ui/Input";
import toast from "react-hot-toast";
import Avatar from "react-avatar";
import { fetchUser } from "services/user.service";
import { fetchTeam } from "services/team.service";
import { createLeadActivity, fetchLeads } from "services/leads.service";
import { fetchAccounts } from "services/account.service";
import { fetchContacts } from "services/contact.service";
import { TaskActivitesById, taskStreamById } from "services/tasks.service";
import { useTasksById } from "hooks/useTasks";
import { useUsers } from "hooks/useUsers";
import { useTeams } from "hooks/useTeams";
import { useAccounts } from "hooks/useAccounts";
import { useNewLeads } from "hooks/useLeads";
import { ParentSelectorModal } from "../../../components/ParentSelectorModal";
import RoleGuard from "components/RoleGuard";
import { canEditRecord, isAdminUser } from "utils/permissions";

// Field-row chrome shared with the leads and account drawers: a coloured icon
// tile, the label above and the value below, so every drawer reads alike.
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

// Section card + heading, so the two tabs stay consistent.
const SectionCard = ({ icon, title, children }) => (
  <div className="border border-border rounded-xl p-4 sm:p-6">
    <h3 className="flex items-center gap-2 text-base font-semibold text-foreground mb-6">
      <Icon name={icon} size={17} className="text-primary" />
      {title}
    </h3>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">{children}</div>
  </div>
);

// A task's priority carries the same weight as its status, so it gets a pill
// of its own rather than plain red text.
const PRIORITY_PILLS = {
  Low: "bg-slate-100 text-slate-700",
  Normal: "bg-sky-100 text-sky-700",
  High: "bg-amber-100 text-amber-700",
  Urgent: "bg-red-100 text-red-700",
};

const Pill = ({ className = "", children }) => (
  <span
    className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium ${className}`}
  >
    {children}
  </span>
);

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
}) => {
  const [activeTab, setActiveTab] = useState("overview");
  const [isEditing, setIsEditing] = useState(false);

  const [team, setTeam] = useState([]);
  const [acc, setAcc] = useState([]);
  const [lead, setLead] = useState([]);
  const [contact, setContact] = useState([]);
  const [mockStream, setmockStream] = useState([]);
  const [showActivityForm, setActivityForm] = useState(false);
  const [activityText, setActivityText] = useState("");
  const [postingActivity, setPostingActivity] = useState(false);
  const [showParentModal, setShowParentModal] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    assignedUserId: "",
    teamId: "",
    status: "",
    priority: "",
    startDate: "",
    dueDate: "",
    description: "",
    parentName: "",
    parentType: "",
  });
  const { data: usersData, isLoading: usersLoading } = useUsers();
  const { data: teamData } = useTeams();
  useEffect(() => {
    if (mode === "add") {
      setFormData({
        name: "",
        assignedUserId: "",
        teamId: "",
        status: "",
        priority: "",
        startDate: "",
        dueDate: "",
        description: "",
        parentName: "", // Account | Lead | Contact (TYPE)
        parentType: "", // record ID
      });
    } else if (deal) {
      setFormData({
        name: deal.name || "",
        assignedUserId: deal.assignedUserId || "",
        teamId: deal.teamId || "",
        status: deal.status || "",
        priority: deal.priority || "",
        startDate: deal.startDate || "",
        dueDate: deal.dueDate || "",
        description: deal.description || "",
        parentName: deal.parentType || "",
        parentType: deal.parentId || "",
      });
    }
  }, [deal, mode]);

  // now use hooks

  // mass update
  const isMassUpdate = mode === "mass-update";
  const [parentPage, setParentPage] = useState(1);
  const limit = 10;
  const {
    data: accountsData,
    isLoading: accountsLoading,
  } = useAccounts({
    page: parentPage,
    limit,
    filters: {},
  });
  const {
    data: leadsData,
    isLoading: leadsLoading,
  } = useNewLeads({
    page: parentPage,
    limit,
    filters: {},
  });
  const [massFields, setMassFields] = useState({
    status: false,
    priority: false,
    assignedUserId: false,
    dueDate: false,
  });
  const toggleMassField = (field) => {
    setMassFields((prev) => ({ ...prev, [field]: !prev[field] }));
  };
  const currentUserId = JSON.parse(localStorage.getItem("login_object"))?.id;

  const canEditDeal = (deal) =>
    // Admins edit everything, as the server allows. Everyone else keeps the
    // stricter rule: only records assigned to them, on top of the ACL.
    isAdminUser() ||
    (canEditRecord("Task", deal) &&
      deal?.assignedUserId === currentUserId);
  // mockactivities

  const STATUS_OPTIONS = [
    { value: "Not Started", label: "Not Started" },
    { value: "Started", label: "Started" },
    { value: "Completed", label: "Completed" },
    { value: "Canceled", label: "Canceled" },
    { value: "Deferred", label: "Deferred" },
  ];
  const Parent_OPTIONS = [
    { value: "Account", label: "Account" },
    { value: "Lead", label: "Lead" },
  ];
  const SOURCE_OPTIONS = [
    { value: "Low", label: "Low" },
    { value: "Normal", label: "Normal" },
    { value: "High", label: "High" },
    { value: "Urgent", label: "Urgent" },
  ];

  // if (!isOpen) return null;

  const formatDate = (date) => {
    if (!date) return "—";

    // Espo format: YYYY-MM-DD HH:mm:ss
    const parsed = new Date(date.replace(" ", "T") + "Z");

    if (isNaN(parsed.getTime())) return "—";

    return parsed.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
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
  const getStageColor = (stage) => {
    const colors = {
      New: "bg-blue-100 text-blue-800",
      Interested: "bg-sky-100 text-sky-800",
      "Follow up": "bg-indigo-100 text-indigo-800",
      Converted: "bg-green-100 text-green-800",
      "Not interested": "bg-orange-100 text-orange-800",
      Broker: "bg-purple-100 text-purple-800",
      "Call Not Picked": "bg-red-100 text-red-800",
      Invalid: "bg-gray-100 text-gray-700",
    };
    return colors?.[stage] || "bg-gray-100 text-gray-800";
  };

  const tabs = [
    { id: "overview", label: "Overview", icon: "Eye" },
    { id: "AssignedUsers", label: "Assigned User", icon: "Users" },
    // { id: "stream", label: "Stream", icon: "Calendar" },

  ];


  const handleChange = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name?.trim()) {
      toast.error("Task name is required");
      return;
    }

    const payload = {
      // ✅ TASK REQUIRED
      name: formData.name.trim(),
      status: formData.status || "Not Started",
      priority: formData.priority || "Normal",

      assignedUserId: formData.assignedUserId || null,

      // ✅ TASK expects ARRAY
      teamsIds: formData.teamId ? [formData.teamId] : [],

      // ✅ DATE FORMAT (EspoCRM Task)
      dateStart: toEspoDateTime(formData.startDate),
      dateEnd: toEspoDateTime(formData.dueDate),

      description: formData.description || "",

      // ✅ CORRECT parent mapping
      parentType: formData.parentName || null, // Account
      parentId: formData.parentType || null, // record ID

      attachmentsIds: [],
      reminders: [],
    };

    console.log("FINAL TASK PAYLOAD 👉", payload);

    try {
      if (mode === "add") {
        // ✅ CREATE
        await onCreate(payload);
        toast.success("Task created successfully");
      } else {
        // ✅ UPDATE (id MUST be passed)
        await onUpdate(deal.id, payload);
        toast.success("Task is Updated");
      }
      setIsEditing(false);
      onClose();
    } catch (err) {
      console.error("Task creation failed", err);
      toast.error("Task is not created");
    }
  };
  const handleBulkUpdate = async (e) => {
    e.preventDefault();

    const payload = {};

    if (massFields.status) payload.status = formData.status;
    if (massFields.priority) payload.priority = formData.priority;
    if (massFields.assignedUserId)
      payload.assignedUserId = formData.assignedUserId;
    if (massFields.dueDate) payload.dateEnd = toEspoDateTime(formData.dueDate);

    if (!Object.keys(payload).length) {
      toast.error("Select at least one field to update");
      return;
    }
    onBulkUpdate(selectedIds, payload);
    onClose();
  };

  // activity operation -------
  const handleDelete = async (e, activity) => {
    e.stopPropagation();
    const ok = window.confirm(`Delete Activity ${activity?.createdByName}?`);
    if (!ok) return;
    await onDelete(activity.id); // 👈 parent ko bol rahe ho
  };
  const createStream = async () => {
    //post activity
    setActivityForm(true);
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
        parentType: "Task", // 👈 MUST
        type: "Post",
        isInternal: false,
        attachmentsIds: [],
      };

      const newActivity = await createLeadActivity(payload);

      // 🔥 UI update instantly
      setmockStream((prev) => [newActivity, ...prev]);

      setActivityText("");
      setActivityForm(false);

      toast.success("Stream posted");
    } catch (err) {
      console.error(err);
      toast.error("Failed to Stream post activity");
    } finally {
      setPostingActivity(false);
    }
  };

  useEffect(() => {
    const loadData = async () => {
      try {
        const [contactRes] =
          await Promise.all([
            fetchContacts(),
          ]);
        setContact(contactRes.list || []);
      } catch (err) {
        console.error("Failed to load data", err);
      }
    };

    loadData();
  }, []);

  const userOptions =
    usersLoading
      ? [{ value: "", label: "Loading users..." }]
      : usersData?.list
        ?.filter((u) => u?.isActive)
        ?.map((u) => ({
          value: u.id,
          label: u.name || u.userName,
        })) || [];
  const teamOptions = teamData?.list?.map((t) => ({
    value: t.id,
    label: t.name,
  }));

  const showForm = mode === "add" || isEditing;
  const handleSelectChange = (name, value) => {
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };
  const toEspoDateTime = (value) => {
    return value ? value.replace("T", " ") + ":00" : null;
  };

  useEffect(() => {
    if (!isOpen) {
      setmockStream([]);
    }
  }, [isOpen]);
  useEffect(() => {
    setParentPage(1);
  }, [formData.parentName]);
  useEffect(() => {
    if (!isOpen) {
      setIsEditing(false);
    }
  }, [isOpen]);
  const getParentTypeOptions = () => {
    let options = [];

    if (formData.parentName === "Account") {
      options =
        accountsData?.list?.map((item) => ({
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
    accountsData?.total > parentPage * limit;

  const hasMoreLeads =
    leadsData?.total > parentPage * limit;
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
                  ? "Mass Update Tasks"
                  : mode === "add"
                    ? "Add Task"
                    : isEditing
                      ? "Edit Task"
                      : deal?.name}
              </h2>
              <span
                className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${getStatusColor(
                  deal?.status,
                )}`}
              >
                {deal?.status}
              </span>
            </div>
            <div className="flex items-center space-x-2">

              {!isMassUpdate && canEditDeal(deal) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (isEditing) {
                      setFormData(deal); // reset on cancel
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
                        searchable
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
                        value={formData.status || "New"}
                        options={STATUS_OPTIONS}
                        onChange={(value) => handleChange("status", value)}
                      />

                      <Select
                        label="priority"
                        value={formData.priority || ""}
                        options={SOURCE_OPTIONS}
                        onChange={(value) => handleChange("priority", value)}
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <Input
                          type="datetime-local"
                          label="Start Date"
                          value={formData.startDate || ""}
                          onChange={(e) =>
                            handleChange("startDate", e.target.value)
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
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Select
                        label="Parent Name"
                        value={formData.parentName || ""}
                        options={Parent_OPTIONS}
                        onChange={(value) => {
                          handleChange("parentName", value);
                          handleChange("parentType", "");
                          setParentPage(1);
                        }}
                      />

                      <Select
                        label="Parent Type"
                        value={formData.parentType || ""}
                        options={getParentTypeOptions()}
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
                  </div>

                  {/* ================= Actions ================= */}
                  <div className="flex justify-end gap-3">
                    <Button type="submit">Save Lead</Button>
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
                      <SectionCard icon="ClipboardList" title="Overview">
                        {/* Name */}
                        <FieldRow icon="ClipboardList" tone="violet" label="Name">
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
                            <Pill className={getStatusColor(deal.status)}>
                              {deal.status}
                            </Pill>
                          ) : (
                            <p className="text-foreground font-medium">None</p>
                          )}
                        </FieldRow>

                        {/* Priority */}
                        <FieldRow icon="Flag" tone="amber" label="Priority">
                          {deal?.priority ? (
                            <Pill
                              className={
                                PRIORITY_PILLS[deal.priority] ||
                                "bg-gray-100 text-gray-700"
                              }
                            >
                              {deal.priority}
                            </Pill>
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
                            {deal?.dateCompleted
                              ? formatDate(deal.dateCompleted)
                              : "None"}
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

                        {/* Teams */}
                        <FieldRow icon="Users" tone="teal" label="Teams Names">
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

                        {/* Collaborators */}
                        <FieldRow
                          icon="UsersRound"
                          tone="sky"
                          label="Collaborators Names"
                          className="md:col-span-2"
                        >
                          {deal?.collaboratorsNames &&
                            Object.keys(deal.collaboratorsNames).length ? (
                            <div className="flex flex-wrap gap-1.5">
                              {Object.entries(deal.collaboratorsNames).map(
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
                      </SectionCard>

                      {/* ================= Audit Information ================= */}
                      <SectionCard icon="History" title="Audit Information">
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

                  {/* {activeTab === "stream" && (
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

                              <p className="text-sm text-muted-foreground mt-1">
                                {getActivityMessage(stream)}
                              </p>

     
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
                  )} */}

                </div>
              </>
            )}

            {isMassUpdate && (
              <>
                <p className="text-sm text-muted-foreground text-center pt-4 fw-bold">
                  Updating {selectedIds.length} selected tasks
                </p>
                <form className="space-y-6 p-6" onSubmit={handleBulkUpdate}>
                  <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                    <div className="grid grid-cols-2">
                      <div className="flex gap-3 items-center">
                        <input
                          type="checkbox"
                          checked={massFields.status}
                          onChange={() => toggleMassField("status")}
                        />
                        <Select
                          label="Status"
                          value={formData.status}
                          options={STATUS_OPTIONS}
                          disabled={!massFields.status}
                          onChange={(v) => handleChange("status", v)}
                        />
                      </div>
                      <div className="flex gap-3 items-center">
                        <input
                          type="checkbox"
                          checked={massFields.priority}
                          onChange={() => toggleMassField("priority")}
                        />
                        <Select
                          label="Priority"
                          value={formData.priority}
                          options={SOURCE_OPTIONS}
                          disabled={!massFields.priority}
                          onChange={(v) => handleChange("priority", v)}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                    <div className="grid grid-cols-2">
                      <div className="flex gap-3 items-center">
                        <input
                          type="checkbox"
                          checked={massFields.assignedUserId}
                          onChange={() => toggleMassField("assignedUserId")}
                        />
                        <Select
                          label="Assigned User"
                          value={formData.assignedUserId}
                          options={userOptions}
                          disabled={!massFields.assignedUserId}
                          onChange={(v) => handleChange("assignedUserId", v)}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                    <div className="grid grid-cols-2">
                      <div className="flex gap-3 items-center">
                        <input
                          type="checkbox"
                          checked={massFields.dueDate}
                          onChange={() => toggleMassField("dueDate")}
                        />
                        <Input
                          type="datetime-local"
                          label="Due Date"
                          value={formData.dueDate}
                          disabled={!massFields.dueDate}
                          onChange={(e) =>
                            handleChange("dueDate", e.target.value)
                          }
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end gap-3">
                    <Button variant="ghost" onClick={onClose}>
                      Cancel
                    </Button>
                    <Button type="submit">
                      Update {selectedIds.length} Tasks
                    </Button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
        <ParentSelectorModal
          open={showParentModal}
          type={formData.parentName}
          onClose={() => setShowParentModal(false)}
          onSelect={(item) => {
            handleChange("parentType", item.id);
          }}
        />
      </div>
    </>
  );
};

export default DealDrawer;
