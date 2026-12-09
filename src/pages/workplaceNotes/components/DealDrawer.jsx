import React, { useEffect, useState } from "react";
import Icon from "../../../components/AppIcon";
import Button from "../../../components/ui/Button";
import Select from "../../../components/ui/Select";
import Input from "components/ui/Input";
import toast from "react-hot-toast";
import Avatar from "react-avatar";
import ReactSelect from "react-select";
import makeAnimated from "react-select/animated";
import { useTeams } from "hooks/useTeams";
import { useUsers } from "hooks/useUsers";
import { useQueryClient } from "@tanstack/react-query";
import { canEditRecord } from "utils/permissions";
import {
  useCreateWorkplacePost,
  useUpdateWorkplacePost,
  useworkplaceActivity,
  useWorkPlaceById,
  useworkplaceStream,
  useWorkPlaceSubs,
} from "hooks/useWorkplace";

import { selectStyles } from "utils/reactSelectTheme";
// Stream-post helpers ------------------------------------------------------

// Turn http(s) URLs in plain text into clickable links. Anything that isn't a
// URL is rendered as inert text — no dangerouslySetInnerHTML, so no XSS.
const linkifyStreamText = (text) => {
  if (!text) return null;
  const parts = String(text).split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary underline break-all hover:text-primary/80"
      >
        {part}
      </a>
    ) : (
      part
    )
  );
};

// Render a stream post with newline preservation, linkification, and a
// Show more / Show less toggle for long posts. `whitespace-pre-line` turns
// `\n\n` into proper paragraph breaks.
const POST_COLLAPSE_THRESHOLD = 400; // characters

const StreamPostBody = ({ text }) => {
  const [expanded, setExpanded] = useState(false);

  // Defensive — sometimes the backend returns `{}` or null for `post`.
  const str = typeof text === "string" ? text : "";
  if (!str.trim()) return null;

  const isLong = str.length > POST_COLLAPSE_THRESHOLD;
  const visible =
    expanded || !isLong ? str : `${str.slice(0, POST_COLLAPSE_THRESHOLD)}…`;

  return (
    <div className="text-sm text-foreground/90 leading-relaxed whitespace-pre-line break-words mt-1">
      {linkifyStreamText(visible)}
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="ml-1 inline text-xs font-medium text-primary hover:text-primary/80 hover:underline"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
};

const DealDrawer = ({
  deal,
  isOpen,
  onClose,
  mode,
  onCreate,
  onUpdate,
  onDelete,
  onBulkUpdate,
  selectedIds = [],
}) => {
  const [activeTab, setActiveTab] = useState("overview");
  const [isEditing, setIsEditing] = useState(false);

  const [showActivityForm, setActivityForm] = useState(false);
  const [activityText, setActivityText] = useState("");
  const [postingActivity, setPostingActivity] = useState(false);
  const [expandedActivityId, setExpandedActivityId] = useState(null);
  const [editingActivityId, setEditingActivityId] = useState(null);
  const [formData, setFormData] = useState({
    name: "",
    category: "",
    impactLevel: "",
    noteType: "",
    incidentDate: "",
    assignedUserId: "",
    teamId: "",
    status: "",
    description: "",
    fieldList: [],
    supportingDocument: [""]
  });
  const queryClient = useQueryClient();
  // Workplace-only stream mutations; they invalidate the workplace stream
  // key themselves, so no manual invalidation is needed below.
  const createPost = useCreateWorkplacePost(deal?.id);
  const updatePost = useUpdateWorkplacePost(deal?.id);
  const { data: usersData } = useUsers();
  const { data: teamData } = useTeams();
  const { data: streamData } = useworkplaceStream(deal?.id, isOpen);
  const { data: activityData } = useworkplaceActivity(deal?.id, isOpen);
  const { data: workplaceById } = useWorkPlaceById(deal?.id, isOpen);

  // Only offer Edit when the ACL grants it for this specific note. Prefer the
  // full record over the partial list-row shape so owner/team fields resolve.
  const canEditDeal = canEditRecord("CWorkplaceNotes", workplaceById || deal);

  const users = usersData?.list || [];
  const team = teamData?.list || [];
  const streams = streamData?.list || [];
  const activities = activityData?.list || [];
  const [isFollowedLocal, setIsFollowedLocal] = useState(workplaceById?.isFollowed);
  // Translate backend shape → form shape so dropdowns / inputs show the right
  // values AND handlers don't blow up:
  //   teamsIds[]                            → teamId (singular)
  //   collaboratorsIds + collaboratorsNames → fieldList: [{value, label}]
  //   incidentDate "YYYY-MM-DD HH:MM:SS"    → "YYYY-MM-DD" (date input)
  //   supportingDocument: any               → array (default [""])
  const dealToFormData = (d) => {
    if (!d) return {};
    const collabIds = Array.isArray(d.collaboratorsIds) ? d.collaboratorsIds : [];
    const collabNames = d.collaboratorsNames || {};
    const fieldList = collabIds.map((id) => ({
      value: id,
      label: collabNames[id] || id,
    }));

    const supportingDocument = Array.isArray(d.supportingDocument)
      ? d.supportingDocument.length
        ? d.supportingDocument
        : [""]
      : [""];

    const incidentDate =
      typeof d.incidentDate === "string"
        ? d.incidentDate.slice(0, 10) // strip any time component
        : "";

    return {
      ...d,
      teamId: d.teamsIds?.[0] || d.teamId || "",
      fieldList,
      supportingDocument,
      incidentDate,
    };
  };

  useEffect(() => {
    if (mode === "add") {
      setFormData({
        name: "",
        category: "",
        impactLevel: "",
        noteType: "",
        incidentDate: "",
        assignedUserId: "",
        teamId: "",
        status: "",
        description: "",
        fieldList: [],
        supportingDocument: [""],
      });
      setIsEditing(true); // form open
    } else if (deal && mode === "view") {
      setFormData(dealToFormData(deal));
      setIsEditing(false);
    }
  }, [deal, mode]);

  // Promote formData to the full record whenever useWorkPlaceById resolves
  // and we're not actively editing. This handles BOTH cases:
  //
  //   1. Cold-start deep link (`/CWorkplaceNotes/view/<id>`): `deal` is a
  //      {id} placeholder → formData starts empty → workplaceById arrives →
  //      formData populated.
  //   2. Row click from the table: `deal` from the list endpoint only has a
  //      subset of fields (no category / impactLevel / noteType / etc.) →
  //      formData starts sparse → workplaceById arrives with the full record
  //      → formData upgraded so the edit form shows ALL pre-filled values.
  //
  // The `isEditing` guard prevents clobbering an active edit session — once
  // the user opens the edit form, the effect stops touching formData.
  useEffect(() => {
    if (!workplaceById || workplaceById.id !== deal?.id) return;
    if (isEditing) return;
    setFormData(dealToFormData(workplaceById));
  }, [workplaceById, deal?.id, isEditing]);

  const animatedComponents = makeAnimated();
  const [massFields, setMassFields] = useState({
    assignedUserId: false,
    status: false,
    teamId: false,
    cNextContactAt: false,
  });

  const toggleMassField = (field) => {
    setMassFields((prev) => ({
      ...prev,
      [field]: !prev[field],
    }));
  };

  const handleEditActivity = (activity) => {
    setEditingActivityId(activity.id);
    setActivityText(activity.post || "");
    setActivityForm(true);
  };
  const toggleActivity = (id) => {
    setExpandedActivityId((prev) => (prev === id ? null : id));
  };
  const showForm = mode === "add" || isEditing;
  const isMassUpdate = mode === "mass-update";

  const formatDate = (date) => {
    if (!date) return "—";

    const safeDate = date.replace(" ", "T"); // 👈 key fix
    const parsed = new Date(safeDate);

    if (isNaN(parsed.getTime())) return "—";

    return parsed.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };
  const formatDateTime = (value) => {
    if (!value) return "—";

    const safe = value.replace(" ", "T"); // EspoCRM fix
    const date = new Date(safe);

    if (isNaN(date.getTime())) return "—";

    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getStageColor = (stage) => {
    const colors = {
      Approved: "bg-blue-100 text-blue-800",
      "Under Review": "bg-purple-100 text-purple-800",
    };
    return colors?.[stage] || "bg-gray-100 text-gray-800";
  };

  const tabs = [
    { id: "overview", label: "Overview", icon: "Eye" },
    { id: "AssignedUsers", label: "Assigned User", icon: "Users" },
    { id: "Stream", label: "Stream", icon: "Calendar" },
    { id: "Activity", label: "Activity", icon: "FileText" },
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
    if (activity._scope === "Call") {
      return `${activity.direction || "Call"} call scheduled`;
    }

    if (activity._scope === "Meeting") {
      return "Meeting scheduled";
    }

    return "Activity updated";
  };

  const handleChange = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name) {
      toast.error("Name is required");
      return;
    }

    // Safe array handling — supportingDocument may not be an array on edit if
    // the backend returns it differently.
    const docs = Array.isArray(formData.supportingDocument)
      ? formData.supportingDocument
      : [];

    const payload = {
      name: formData.name,
      category: formData.category,
      impactLevel: formData.impactLevel,
      noteType: formData.noteType,
      incidentDate: formData.incidentDate,
      assignedUserId: formData.assignedUserId,
      teamsIds: formData.teamId ? [formData.teamId] : [],
      status: formData.status,
      description: formData.description,
      collaboratorsIds: Array.isArray(formData.fieldList)
        ? formData.fieldList.map((u) => u.value).filter(Boolean)
        : [],
      supportingDocument: docs.filter(
        (url) => typeof url === "string" && url.trim() !== ""
      ),
    };

    try {
      if (mode === "add") {
        await onCreate(payload);
        toast.success("Workplace note created");
      } else {
        await onUpdate(deal.id, payload);
        toast.success("Workplace note updated");
      }
      // Close only on success — leave the form open so the user can fix and
      // retry if the API fails.
      onClose?.();
    } catch (err) {
      console.error("Workplace note save failed", err);
      toast.error(err?.message || "Failed to save workplace note");
    }
  };
  const handleBulkUpdate = (e) => {
    e.preventDefault();

    const payload = {};

    if (massFields.assignedUserId)
      payload.assignedUserId = formData.assignedUserId;

    if (massFields.cNextContactAt)
      payload.cNextContactAt = toEspoDateTime(formData.cNextContactAt);

    if (massFields.status) payload.status = formData.status;



    if (!Object.keys(payload).length) {
      toast.error("Select at least one field");
      return;
    }

    onBulkUpdate(payload);
    onClose();
  };

  const handleDelete = async (e, activity) => {
    e.stopPropagation();
    const ok = window.confirm(`Delete Stream ${activity?.createdByName}?`);
    if (!ok) return;
    await onDelete(activity.id); // 👈 parent ko bol rahe ho
    queryClient.invalidateQueries(["workplace-stream", deal.id]);
  };
  const createActivity = async () => {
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

      if (editingActivityId) {
        // A stream comment is a Note record, so editing it is a PUT on that
        // record — not a post to the parent's /stream endpoint.
        await updatePost.mutateAsync({
          postId: editingActivityId,
          post: activityText,
        });

        toast.success("Comment updated");
      } else {
        // The service attaches it to this note via parentType
        // "CWorkplaceNotes", which is what GET /CWorkplaceNotes/{id}/stream
        // reads back.
        await createPost.mutateAsync(activityText);

        toast.success("Comment posted");
      }

      setActivityText("");
      setEditingActivityId(null);
      setActivityForm(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to save activity");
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

  const statusOptions = [
    { value: "Approved", label: "Approved" },
    { value: "UnderReview", label: "Under Review" }
  ];


  const handleSelectChange = (name, value) => {
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };
  const toEspoDateTime = (value) => {
    if (!value) return null;

    // already Espo format → do nothing
    if (value.includes(" ")) {
      return value;
    }

    // from datetime-local input
    return value.replace("T", " ") + ":00";
  };
  const { mutate: toggleFollow, isPending } = useWorkPlaceSubs();


  useEffect(() => {
    setIsFollowedLocal(workplaceById?.isFollowed);
  }, [workplaceById]);
  const handleFollowToggle = () => {
    if (!deal?.id || isPending) return;

    // ⚡ instant UI
    setIsFollowedLocal(prev => !prev);

    toggleFollow({
      id: deal.id,
      isFollowed: workplaceById?.isFollowed,
    });
  };
  const categoryOptions = [
    { value: "Behaviour & Professional Conduct", label: "Behaviour & Professional Conduct" },
    { value: "Client Handling", label: "Client Handling" },
    { value: "Core Performance", label: "Core Performance" },
    { value: "Discipline & Reliability", label: "Discipline & Reliability" },
    { value: "Exceptional Cases", label: "Exceptional Cases" },
    { value: "Leadership & Mentorship", label: "Leadership & Mentorship" },
    { value: "Learning & Growth", label: "Learning & Growth" },
    { value: "Ownership & Initiative", label: "Ownership & Initiative" },
    { value: "Process & Compliance", label: "Process & Compliance" },
    { value: "Team & Collaboration", label: "Team & Collaboration" }
  ];
  const impactLevelOptions = [
    { value: "Low", label: "Low" },
    { value: "Medium", label: "Medium" },
    { value: "High", label: "High" },
    { value: "Critical", label: "Critical" }
  ];
  const handleFieldListChange = (selectedOptions) => {
    const selected = selectedOptions || [];

    setFormData((prev) => ({
      ...prev,
      fieldList: selected,
    }));
  };

  const addSupportingDoc = () => {
    // 🚫 prevent adding new empty field if last is empty
    const last = formData.supportingDocument.at(-1);

    if (!last || last.trim() === "") return;

    setFormData((prev) => ({
      ...prev,
      supportingDocument: [...prev.supportingDocument, ""]
    }));
  };

  const removeSupportingDoc = (index) => {
    if (formData.supportingDocument.length === 1) return; // keep at least one

    setFormData((prev) => ({
      ...prev,
      supportingDocument: prev.supportingDocument.filter(
        (_, i) => i !== index
      )
    }));
  };

  const handleSupportingDocChange = (index, value) => {
    const updated = [...formData.supportingDocument];
    updated[index] = value;

    setFormData((prev) => ({
      ...prev,
      supportingDocument: updated
    }));
  };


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
                {mode === "mass-update"
                  ? `Mass Update (${selectedIds.length}) WorkPlace`
                  : mode === "add"
                    ? "Add WorkPlace"
                    : isEditing
                      ? "Edit WorkPlace"
                      : deal?.name}
              </h2>
              <span
                className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${getStageColor(
                  deal?.status,
                )}`}
              >
                {mode !== "view" && deal && <span>{deal.status}</span>}
              </span>
            </div>
            <div className="flex items-center space-x-2">
              {mode == "view" && canEditDeal && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    // Always rebuild from the most complete source available.
                    // `workplaceById` (full record) wins over `deal` (which is
                    // often just the partial list-row shape). Covers both
                    // Edit → fresh values, and Cancel → revert to backend truth.
                    setFormData(dealToFormData(workplaceById || deal));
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
            {showForm && !isMassUpdate && (
              <div className="p-6">
                {/* Lead Form Here */}
                <form onSubmit={handleSubmit} className="space-y-6">
                  {/* ================= Overview ================= */}
                  <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                    {/* Name */}
                    <div className="grid gap-2">
                      <label htmlFor="">Subject</label>
                      <textarea
                        className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                        label="Description"
                        rows={4}
                        value={formData.name || ""}
                        placeholder="Subject..."
                        onChange={(e) =>
                          handleChange("name", e.target.value)
                        }
                      />
                    </div>

                    {/* Project & Next Contact */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Select
                        label="Category"
                        value={formData.category || ""}
                        options={categoryOptions}
                        onChange={(value) =>
                          handleSelectChange("category", value)
                        }
                      />
                      <Select
                        label="Impact Level"
                        value={formData.impactLevel || ""}
                        options={impactLevelOptions}
                        onChange={(value) =>
                          handleSelectChange("impactLevel", value)
                        }
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                      <Select
                        label="Note Type"
                        value={formData.noteType || ""}
                        options={[
                          { value: "Positive", label: "Positive" },
                          { value: "Negative", label: "Negative" },
                        ]}
                        onChange={(value) =>
                          handleSelectChange("noteType", value)
                        }
                      />
                    </div>
                    <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                      <Input
                        type="date"
                        label="Incident Date"
                        value={formData.incidentDate}
                        onChange={(e) => handleChange("incidentDate", e.target.value)}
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
                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-foreground mb-2">
                        CC
                      </label>
                      <ReactSelect
                        styles={selectStyles}
                        isMulti
                        closeMenuOnSelect={false}
                        components={animatedComponents}
                        options={userOptions}
                        value={formData.fieldList}
                        onChange={handleFieldListChange}
                        placeholder="Select Field List..."
                        classNamePrefix="react-select"
                        styles={{
                          control: (base, state) => ({
                            ...base,
                            minHeight: "42px",
                            borderColor: state.isFocused ? "#a3d9a5" : "#a3d9a5",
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
                  </div>

                  {/* ================= Details ================= */}
                  <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                    <h3 className="font-medium text-foreground">Details</h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Select
                        label="Status"
                        value={formData.status || "New"}
                        options={statusOptions}
                        onChange={(value) => handleChange("status", value)}
                      />
                      <div>
                        <label className="block text-sm font-medium mb-2">
                          Supporting Documents (URLs)
                        </label>

                        <div className="space-y-2">
                          {formData.supportingDocument.map((url, index) => (
                            <div key={index} className="flex items-center gap-2">
                              <Input
                                type="text"
                                placeholder="Enter URL"
                                value={url}
                                onChange={(e) =>
                                  handleSupportingDocChange(index, e.target.value)
                                }
                              />

                              {/* ❌ Show remove only if value exists */}
                              {url && (
                                <button
                                  type="button"
                                  onClick={() => removeSupportingDoc(index)}
                                  className="text-red-500 hover:text-red-700 text-lg"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          ))}

                          {/* ➕ Inline Add Button */}
                          <button
                            type="button"
                            onClick={addSupportingDoc}
                            className="text-sm text-primary hover:underline"
                          >
                            + Add URL
                          </button>
                        </div>
                      </div>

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
            {/* mass upadte */}
            {isMassUpdate && (
              <form className="space-y-6 p-5" onSubmit={handleBulkUpdate}>
                <h3 className="text-lg font-semibold text-foreground">
                  Mass Update Leads
                </h3>

                <p className="text-sm text-muted-foreground">
                  Updating {selectedIds.length} selected Leads
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Assigned User */}
                  <div className="flex items-center gap-3">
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

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Team */}
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={massFields.teamId}
                      onChange={() => toggleMassField("teamId")}
                    />
                    <Select
                      label="Team"
                      value={formData.teamId}
                      options={teamOptions}
                      disabled={!massFields.teamId}
                      onChange={(v) => handleChange("teamId", v)}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-4">
                  <Button variant="ghost" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button type="submit">
                    Update {selectedIds.length} Accounts
                  </Button>
                </div>
              </form>
            )}

            {!showForm && !isMassUpdate && deal && (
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
                  <button
                    onClick={handleFollowToggle}
                    disabled={isPending}
                    className={`flex items-center space-x-2 px-3 py-2 rounded-lg bg-gray-100 ${isFollowedLocal ? "text-primary-foreground bg-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      }`}
                  >
                    {isFollowedLocal ? (
                      <span>Followed</span>
                    ) : (
                      <>
                        <Icon name="Rss" size={16} />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6">
                  {activeTab === "overview" && (
                    <div className="space-y-6">
                      {/* ================= Overview ================= */}
                      <div className="border border-border rounded-xl p-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {/* Name */}
                          <div className="col-span-2">
                            <p className="text-base text-muted-foreground">
                              Suject
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.name || "—"}
                            </p>
                          </div>
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Category
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.category || "—"}
                            </p>
                          </div>
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Impact Level
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.impactLevel || "—"}
                            </p>
                          </div>





                          {/* City */}
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Note Type
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.noteType || "—"}
                            </p>
                          </div>
                          {/* City */}
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Status
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.status || "—"}
                            </p>
                          </div>

                          {/* Next Contact */}
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Incident Date
                            </p>
                            <p className="text-foreground font-medium">
                              {deal?.incidentDate
                                ? formatDate(workplaceById?.incidentDate)
                                : "—"}
                            </p>
                          </div>

                          {/* Project Name */}
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Supporting Document
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.supportingDocument || "—"}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* ================= Details ================= */}
                      <div className="border border-border rounded-xl p-6">
                        <h3 className="text-base font-semibold text-foreground mb-6">
                          Details
                        </h3>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                          {/* Status */}
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Created
                            </p>
                            <span className="inline-flex py-1">
                              {formatDate(workplaceById?.createdAt)} : {workplaceById?.createdByName || "—"}
                            </span>
                          </div>

                          {/* Modified */}
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Modified
                            </p>
                            <span className="inline-flex py-1">
                              {formatDate(workplaceById?.modifiedAt)} : {workplaceById?.modifiedByName || "—"}
                            </span>
                          </div>

                          <div className="md:col-span-2">
                            <p className="text-sm text-muted-foreground">
                              Description
                            </p>
                            <p className="text-foreground leading-relaxed mt-1">
                              {workplaceById?.description || "—"}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === "Stream" && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-lg font-medium text-foreground">
                          Recent Stream
                        </h3>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={createActivity}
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
                                {editingActivityId ? "Update" : "Post"}
                                <Icon
                                  name={editingActivityId ? "Save" : "Send"}
                                  size={16}
                                  className="mr-1"
                                />
                              </Button>
                            </div>
                          </form>
                        )}
                        {streams?.map((activity) => (
                          <div
                            key={activity.id}
                            className="flex space-x-3 p-4 bg-muted/30 rounded-lg"
                          >
                            {/* AVATAR */}
                            <Avatar
                              name={activity.createdByName || "System"}
                              size="36"
                              round
                              textSizeRatio={2}
                              color={
                                activity.createdById === "system"
                                  ? "#9CA3AF"
                                  : undefined
                              }
                            />

                            {/* CONTENT */}
                            <div className="flex-1">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center space-x-2">
                                  <h4 className="font-medium text-foreground">
                                    {activity.createdByName || "System"}
                                  </h4>

                                  <Icon
                                    name={getActivityIcon(activity.type)}
                                    size={14}
                                    className={getActivityIconColor(
                                      activity.type,
                                    )}
                                  />

                                  <span className="text-xs text-muted-foreground">
                                    {activity.type}
                                  </span>
                                </div>

                                <span className="text-xs text-muted-foreground">
                                  {formatDate(activity.createdAt)}
                                </span>
                                <div
                                  className={`flex items-center space-x-1 transition-opacity`}
                                >
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleEditActivity(activity)}
                                    className="h-8 w-8 hidden"
                                  >
                                    <Icon name="Edit" size={14} />
                                  </Button>

                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={(e) => handleDelete(e, activity)}
                                    className="h-8 w-8 text-destructive hover:text-destructive"
                                  >
                                    <Icon name="Trash2" size={14} />
                                  </Button>
                                </div>
                              </div>

                              {/* MESSAGE — Post types get the rich body
                                  renderer (line breaks + clickable URLs +
                                  show more); all other types stay as a
                                  single-line summary. */}
                              {activity?.type === "Post" ? (
                                <StreamPostBody text={activity.post} />
                              ) : (
                                <p className="text-sm text-muted-foreground mt-1">
                                  {getActivityMessage(activity)}
                                </p>
                              )}

                              {/* STATUS BADGE */}
                              {activity?.data?.value && (
                                <span
                                  className={`inline-block mt-2 px-2 py-0.5 text-xs rounded-full ${getStageColor(
                                    activity.data.value,
                                  )}`}
                                >
                                  {activity.data.value}
                                </span>
                              )}

                              {activity?.data?.statusValue && (
                                <span
                                  className={`inline-block mt-2 px-2 py-0.5 text-xs rounded-full ${getStageColor(
                                    activity.data.statusValue,
                                  )}`}
                                >
                                  {activity.data.statusValue}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeTab === "AssignedUsers" && (
                    <div className="space-y-6">
                      {/* ================= Assigned User ================= */}
                      <div className="border border-border rounded-xl p-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {/* Assigned User */}
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Assigned User
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.assignedUserName || "—"}
                            </p>
                          </div>

                          {/* Followers */}
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Teams Names
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.teamsNames ? (
                                <div className="flex flex-wrap gap-2">
                                  {Object.entries(
                                    workplaceById.teamsNames,
                                  ).map(([id, name]) => (
                                    <span
                                      key={id}
                                      className="text-sm text-primary font-medium"
                                    >
                                      {name}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span>—</span>
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Collaborators Names
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.collaboratorsNames ? (
                                <div className="flex flex-wrap gap-2">
                                  {Object.entries(
                                    workplaceById.collaboratorsNames
                                  ).map(([id, name]) => (
                                    <span
                                      key={id}
                                      className="text-sm text-primary font-medium"
                                    >
                                      {name}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span>—</span>
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Followers Names
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.followersNames ? (
                                <div className="flex flex-wrap gap-2">
                                  {Object.entries(
                                    workplaceById.followersNames
                                  ).map(([id, name]) => (
                                    <span
                                      key={id}
                                      className="text-sm text-primary font-medium"
                                    >
                                      {name}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span>—</span>
                              )}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* ================= Audit Information ================= */}
                      <div className="border border-border rounded-xl p-6">
                        <h3 className="text-base font-semibold text-foreground mb-6">
                          Audit Information
                        </h3>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {/* Created */}
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Created
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.createdAt
                                ? `${formatDateTime(workplaceById.createdAt)} by ${workplaceById?.createdByName || "—"}`
                                : "—"}
                            </p>
                          </div>

                          {/* Modified */}
                          <div>
                            <p className="text-sm text-muted-foreground">
                              Last Modified
                            </p>
                            <p className="text-foreground font-medium">
                              {workplaceById?.modifiedAt
                                ? `${formatDateTime(workplaceById.modifiedAt)} by ${workplaceById?.modifiedByName || "—"}`
                                : "—"}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === "Activity" && (
                    <div className="space-y-4">
                      {activities?.length > 0 ? (
                        activities.map((activity) => (
                          <div
                            key={activity.id}
                            onClick={() => toggleActivity(activity.id)}
                            className={`cursor-pointer rounded-lg p-4 transition-all duration-300${expandedActivityId === activity.id
                              ? "bg-muted shadow-sm"
                              : "bg-muted/30 hover:bg-muted"
                              }`}
                          >
                            {/*  */}
                            <div className="flex space-x-3">
                              <Avatar
                                name={activity.name || "System"}
                                size="36"
                                round
                                textSizeRatio={2}
                              />

                              <div className="flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4 className="font-medium text-foreground">
                                    {activity.name || "Activity"}
                                  </h4>

                                  <span className="text-xs text-muted-foreground">
                                    {activity._scope}
                                  </span>

                                  {activity.status && (
                                    <span
                                      className={`px-2 py-0.5 text-xs rounded-full ${getStageColor(
                                        activity.status,
                                      )}`}
                                    >
                                      {activity.status}
                                    </span>
                                  )}
                                </div>

                                <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                                  <span className="flex items-center gap-1">
                                    <Icon name="Clock" size={12} />
                                    {formatDate(activity.dateStart)}
                                  </span>

                                  {activity.duration && (
                                    <span className="flex items-center gap-1">
                                      <Icon name="Timer" size={12} />
                                      {Math.round(activity.duration / 60)} min
                                    </span>
                                  )}

                                  {activity.parentType && (
                                    <span className="flex items-center gap-1">
                                      <Icon name="Link" size={12} />
                                      {activity.parentType}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/*  */}
                            <div
                              className={`overflow-hidden transition-all duration-300 ease-in-out ${expandedActivityId === activity.id
                                ? "max-h-[600px] opacity-100 mt-4"
                                : "max-h-0 opacity-0"
                                }`}
                            >
                              <div className="border-t pt-4 text-sm text-muted-foreground">
                                <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                  <div>
                                    <p className="text-xs">Direction</p>
                                    <p className="font-medium text-foreground">
                                      {activity.direction}
                                    </p>
                                  </div>

                                  <div>
                                    <p className="text-xs">Assigned User</p>
                                    <p className="font-medium text-foreground">
                                      {activity.assignedUserName}
                                    </p>
                                  </div>

                                  <div>
                                    <p className="text-xs">Date Start</p>
                                    <p className="font-medium text-foreground">
                                      {formatDateTime(activity.dateStart)}
                                    </p>
                                  </div>

                                  <div>
                                    <p className="text-xs">Date End</p>
                                    <p className="font-medium text-foreground">
                                      {formatDateTime(activity.dateEnd)}
                                    </p>
                                  </div>

                                  <div>
                                    <p className="text-xs">Duration</p>
                                    <p className="font-medium text-foreground">
                                      {Math.round(activity.duration / 60)} min
                                    </p>
                                  </div>

                                  <div>
                                    <p className="text-xs">Parent</p>
                                    <p className="font-medium text-primary">
                                      {activity.parentType}
                                    </p>
                                  </div>

                                  <div>
                                    <p className="text-xs">Created</p>
                                    <p className="font-medium text-foreground">
                                      {formatDate(activity.createdAt)}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="flex flex-col items-center justify-center py-10 text-center">
                          <img
                            src="/assets/images/no-content.png"
                            alt="No Activities"
                            className="w-40 opacity-80"
                          />
                          <p className="mt-3 text-sm text-muted-foreground">
                            Currently you don't have any activities
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export default React.memo(DealDrawer);
