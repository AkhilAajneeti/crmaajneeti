import { handleAuthError } from "utils/authError";
import { API_BASE_URL } from "utils/apiConfig";
export const fetchRoles=async()=>{
    const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/role`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      token: token, // ✅ backend expects this
    },
  });
  
  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch Roles");
  }
  return await res.json();
}

export const createUser = async (payload) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/User`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token: token },

    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error("API ERROR:", text);
    throw new Error("User is not created", text);
  }
  // EspoCRM returns array
  return text ? JSON.parse(text) : null;
};