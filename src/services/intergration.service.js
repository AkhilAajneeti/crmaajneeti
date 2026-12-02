import { handleAuthError } from "utils/authError";
import { API_BASE_URL } from "utils/apiConfig";
// fetch
export const fetchIntegrationAcc = async () => {
  const token = localStorage.getItem("auth_token");


  const res = await fetch(`${API_BASE_URL}/LeadCapture`, {
    method: "GET",
    headers: {
      "Content-Type": "text/plain",
      token: token, // ✅ backend expects this
    },
  });

  if (!res.ok) {

    handleAuthError(res);

    throw new Error("Failed to fetch integration accounts");
  }

  return await res.json();
};

// fetch by id
export const fetchIntegrationAccById = async (id) => {
  const token = localStorage.getItem("auth_token");


  const res = await fetch(`${API_BASE_URL}/LeadCapture/${id}`, {
    method: "GET",
    headers: {
      "Content-Type": "text/plain",
      token: token, // ✅ backend expects this
    },
  });

  if (!res.ok) {

    handleAuthError(res);

    throw new Error("Failed to fetch integration accounts");
  }

  return await res.json();
};

// post integrate
export const integrateAcc = async (payload) => {
  const token = localStorage.getItem("auth_token");


  const res = await fetch(`${API_BASE_URL}/LeadCapture`, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain",
      token: token, // ✅ backend expects this
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data?.message || "Failed to submit lead");
  }

  return data;
};

// update integrate
export const updateIntergrateAcc = async (id, payload) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(
    `${API_BASE_URL}/LeadCapture/${id}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "text/plain",
        Accept: "application/json",
        token: token,
      },
      body: JSON.stringify(payload),
    },
  );

  const text = await res.text();
  if (!res.ok) {
    throw new Error(text || "Integrated Account updation failed");
  }

  return text ? JSON.parse(text) : null;
};


/* DELETE  integrataion*/
export const deleteIntegration = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(
    `${API_BASE_URL}/LeadCapture/${id}`,
    {
      method: "DELETE",
      headers: { "Content-Type": "text/plain", token: token },
    },
  );
  return res.json();
};
