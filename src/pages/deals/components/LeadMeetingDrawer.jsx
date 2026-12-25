import React, { Suspense, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  createMeeting,
  deleteActivity,
  fetchMeetingById,
  updateMeeting,
} from "services/meeting.service";

// The Meeting page's own drawer, so a meeting made from a lead behaves exactly
// like one made on the Meeting page (reminders, time zone, attendees). Loaded
// only when first opened, so the Leads page stays as light as before.
const MeetingDrawer = React.lazy(() =>
  import("pages/meeting/components/DealDrawer"),
);

const pad = (n) => String(n).padStart(2, "0");
const toLocalInput = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Next whole hour from now, and one hour after it.
const defaultTimes = () => {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return { startDate: toLocalInput(start), dueDate: toLocalInput(end) };
};

const leadDescription = (lead) =>
  [
    lead?.phoneNumber && `Phone: ${lead.phoneNumber}`,
    lead?.emailAddress && `Email: ${lead.emailAddress}`,
    lead?.cProject && `Project: ${lead.cProject}`,
  ]
    .filter(Boolean)
    .join("\n");

/**
 * Meeting form/view opened on top of a lead's drawer.
 *   panel = { mode: "add" }            → new meeting, pre-filled for this lead
 *   panel = { mode: "view", id }       → an existing meeting of this lead
 */
const LeadMeetingDrawer = ({ lead, panel, onClose }) => {
  const queryClient = useQueryClient();
  const [shown, setShown] = useState(false);

  // Slide in after mounting, slide out before unmounting.
  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(raf);
  }, []);
  const close = () => {
    setShown(false);
    setTimeout(onClose, 300);
  };

  const mode = panel?.mode === "view" ? "view" : "add";
  const meetingQuery = useQuery({
    queryKey: ["meeting", panel?.id],
    queryFn: () => fetchMeetingById(panel.id),
    enabled: mode === "view" && !!panel?.id,
  });

  // Built once per opening, so the start time is "next hour" from now.
  const prefill = useMemo(() => {
    if (mode !== "add" || !lead?.id) return null;
    const me = JSON.parse(localStorage.getItem("login_object") || "null");
    return {
      name: `Meeting with ${lead.name || "lead"}`,
      status: "Planned",
      assignedUserId: me?.id || "",
      duration: "1h",
      ...defaultTimes(),
      description: leadDescription(lead),
      parentName: "Lead", // parent TYPE (the form's naming)
      parentType: lead.id, // parent ID
      attendeeLeads: [lead.id],
      reminders: [{ type: "Popup", seconds: 900 }],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, lead?.id]);

  const refreshAfterChange = () => {
    queryClient.invalidateQueries({ queryKey: ["lead-activity", lead?.id] });
    queryClient.invalidateQueries({ queryKey: ["meetings"] });
    queryClient.invalidateQueries({ queryKey: ["meeting-reminders"] });
  };

  // Errors are re-thrown: the form then shows its own error toast and stays
  // open with what the user typed.
  const handleCreate = async (payload) => {
    await createMeeting(payload);
    refreshAfterChange();
    toast.success("Meeting created successfully");
  };

  const handleUpdate = async (id, payload) => {
    await updateMeeting(id, payload);
    refreshAfterChange();
    queryClient.invalidateQueries({ queryKey: ["meeting", id] });
    toast.success("Meeting updated successfully");
  };

  const handleDeleteActivity = async (id) => {
    try {
      await deleteActivity(id);
      queryClient.invalidateQueries({ queryKey: ["meetingStream", panel?.id] });
      toast.success("Activity deleted successfully");
    } catch (err) {
      console.error("Delete failed", err);
      toast.error("Activity could not be deleted");
    }
  };

  const contextLead = lead?.id ? { id: lead.id, name: lead.name } : null;

  // Portal to <body>: the lead drawer is transformed, which would otherwise
  // trap this fixed-position drawer inside it. z-[60] keeps it above.
  return createPortal(
    <div className="relative z-[60]">
      <Suspense fallback={null}>
        <MeetingDrawer
          mode={mode}
          deal={mode === "view" ? meetingQuery.data : undefined}
          isOpen={shown}
          onClose={close}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
          onDelete={handleDeleteActivity}
          onBulkUpdate={() => {}}
          prefill={prefill}
          contextLead={contextLead}
          lockParent={mode === "add"}
        />
      </Suspense>
    </div>,
    document.body,
  );
};

export default LeadMeetingDrawer;
