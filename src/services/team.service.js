import { handleAuthError } from "utils/authError";
import { API_BASE_URL } from "utils/apiConfig";
export const fetchTeam = async () => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Team`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      token: token, // ✅ backend expects this
    },
  });
  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch User's");
  }
  return await res.json();
}



export const fetchTeamById = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/team/${id}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      token: token, // ✅ backend expects this
    },
  });
  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch team's by id");
  }
  return await res.json();
}
export const fetchTeamUser = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/team/${id}/users`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      token: token, // ✅ backend expects this
    },
  });
  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch team's by id");
  }
  return await res.json();
}

export const createTeam = async (payload) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/team`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token: token },

    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error("API ERROR:", text);
    throw new Error("Team is not created", text);
  }
  // EspoCRM returns array
  return text ? JSON.parse(text) : null;
};

export const updateTeam = async (id, payload) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(
    `${API_BASE_URL}/team/${id}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        token: token,
      },
      body: JSON.stringify(payload),
    }
  );

  const text = await res.text();
  if (!res.ok) {
    throw new Error(text || "User update failed");
  }

  return text ? JSON.parse(text) : null;
};


export const deleteTeam = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(
    `${API_BASE_URL}/team/${id}`,
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json", token: token },
    }
  );
  if (!res.ok) {
    throw new Error("Failed to delete team");
  }
  return res.json();
};