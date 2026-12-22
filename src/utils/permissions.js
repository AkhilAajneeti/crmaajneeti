const ACCESS_ALLOW_VALUES = ["yes", "all", "team", "own"];

export const getStoredAcl = () => {
  try {
    const storedAcl = localStorage.getItem("acl");
    if (storedAcl) return JSON.parse(storedAcl);

    const storedUser = localStorage.getItem("login_object");
    if (!storedUser) return null;

    return JSON.parse(storedUser)?.acl || null;
  } catch {
    return null;
  }
};

export const hasAcl = () => Boolean(getStoredAcl());

/**
 * EspoCRM admins bypass roles entirely on the SERVER — every entity, record,
 * field and permission is open to them. The UI has to answer the same way, or
 * it hides buttons for actions the server would happily allow. So every check
 * below returns "allowed" for an admin before it looks at the ACL at all.
 */
export const isAdminUser = () => {
  try {
    const user = JSON.parse(localStorage.getItem("login_object") || "{}");
    return String(user?.type ?? "").toLowerCase() === "admin";
  } catch {
    return false;
  }
};

const isAllowedValue = (value) => {
  if (value === true) return true;
  if (value === false || value == null) return false;

  return ACCESS_ALLOW_VALUES.includes(String(value).toLowerCase());
};

export const canEntity = (entity, action = "read") => {
  if (isAdminUser()) return true;
  const acl = getStoredAcl();
  if (!acl) return true;

  const entityAcl = acl?.table?.[entity];
  if (entityAcl === true) return true;
  if (!entityAcl) return false;

  return isAllowedValue(entityAcl?.[action]);
};

export const canRead = (entity) => canEntity(entity, "read");
export const canCreate = (entity) => canEntity(entity, "create");
export const canEdit = (entity) => canEntity(entity, "edit");
export const canDelete = (entity) => canEntity(entity, "delete");

const getStoredUser = () => {
  try {
    const storedUser = localStorage.getItem("login_object");
    return storedUser ? JSON.parse(storedUser) : null;
  } catch {
    return null;
  }
};

const getEntityActionValue = (entity, action) => {
  if (isAdminUser()) return "all";
  const acl = getStoredAcl();
  const entityAcl = acl?.table?.[entity];

  if (!acl) return null;
  if (entityAcl === true) return "all";

  return entityAcl?.[action] || "no";
};

const isOwnRecord = (record, user) => {
  if (!record || !user?.id) return false;

  // An "own" grant means the record is assigned to the user. When the record
  // carries an assignedUser at all, that field alone decides — treating
  // creator/owner as ownership too would show Edit on records the server then
  // rejects (e.g. a Case you created but which is assigned to someone else).
  if ("assignedUserId" in record) return record.assignedUserId === user.id;

  // Entities with no assignedUser (e.g. the user-keyed profile record) fall
  // back to the other ownership fields.
  return [
    record.id,
    record.createdById,
    record.ownerId,
    record.userId,
  ].includes(user.id);
};

const isTeamRecord = (record, user) => {
  const userTeamIds = user?.teamsIds || [];
  const recordTeamIds = record?.teamsIds || (record?.teamId ? [record.teamId] : []);

  return recordTeamIds.some((teamId) => userTeamIds.includes(teamId));
};

// Raw scope value for an entity/action: "all" | "team" | "own" | "yes" | "no".
// Useful when you need to distinguish *how much* access someone has, not just
// whether they have any — e.g. entity-wide edit ("all") vs owner-only ("own").
export const getScopeLevel = (entity, action = "edit") =>
  getEntityActionValue(entity, action);

// Whether the ACL actually says anything about this field. `fieldTable` is a
// sparse deny list, so "absent" means permitted — which is indistinguishable
// from "allowed on purpose" unless you ask this question directly.
//
// Use it to let a temporary front-end rule apply only while the backend is
// silent: once a role defines the field, the ACL answer should win.
export const hasFieldRule = (entity, field) => {
  const acl = getStoredAcl();
  return Boolean(acl?.fieldTable?.[entity]?.[field]);
};

export const canEntityRecord = (entity, action, record) => {
  if (isAdminUser()) return true;
  const rawAccess = getEntityActionValue(entity, action);
  const access = typeof rawAccess === "string" ? rawAccess.toLowerCase() : rawAccess;
  if (access == null) return true;
  if (access === true || access === "yes" || access === "all") return true;
  if (access === false || access === "no") return false;

  const user = getStoredUser();

  if (access === "own") return isOwnRecord(record, user);
  if (access === "team") return isOwnRecord(record, user) || isTeamRecord(record, user);

  return isAllowedValue(access);
};

export const canEditRecord = (entity, record) =>
  canEntityRecord(entity, "edit", record);

export const canDeleteRecord = (entity, record) =>
  canEntityRecord(entity, "delete", record);

export const canGlobal = (permissionKey) => {
  if (isAdminUser()) return true;
  const acl = getStoredAcl();
  if (!acl) return true;

  return isAllowedValue(acl?.[permissionKey]);
};

export const canReadField = (entity, field) => {
  if (isAdminUser()) return true;
  const acl = getStoredAcl();
  if (!acl) return true;

  const fieldAcl = acl?.fieldTable?.[entity]?.[field];
  if (!fieldAcl) return true;

  return isAllowedValue(fieldAcl?.read);
};

export const canEditField = (entity, field) => {
  if (isAdminUser()) return true;
  const acl = getStoredAcl();
  if (!acl) return true;

  const fieldAcl = acl?.fieldTable?.[entity]?.[field];
  if (!fieldAcl) return true;

  return isAllowedValue(fieldAcl?.edit);
};
