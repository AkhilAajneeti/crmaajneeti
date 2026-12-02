import { handleAuthError } from "utils/authError";
import { API_BASE_URL } from "utils/apiConfig";
// lead-->source
export const fetchSources = async () => {
    const token = localStorage.getItem("auth_token")
    const res = await fetch(`${API_BASE_URL}/Admin/fieldManager/Lead/source`, {
        method: 'GET',
        headers: {
            "Content-type": "application/json",
            token: token
        }
    });
    if (!res.ok) {
        handleAuthError(res);
        throw new Error("Failed to fetch accounts");

    }
    return await res.json();
}

//Task -> Priority
export const fetchStatus = async () => {
    const token = localStorage.getItem("auth_token")
    const res = await fetch(`${API_BASE_URL}/Admin/fieldManager/Lead/status`, {
        method: 'GET',
        headers: {
            "Content-type": "application/json",
            token: token
        }
    });
    if (!res.ok) {
        handleAuthError(res);
        throw new Error("Failed to fetch accounts");

    }
    return await res.json();
}

//account -> types
export const fetchAccountType = async () => {
    const token = localStorage.getItem("auth_token")
    const res = await fetch(`${API_BASE_URL}/Admin/fieldManager/Account/type`, {
        method: 'GET',
        headers: {
            "Content-type": "application/json",
            token: token
        }
    });
    if (!res.ok) {
        handleAuthError(res);
        throw new Error("Failed to fetch accounts");

    }
    return await res.json();
}
