import axios from "axios";

const configuredBaseURL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const baseURL = configuredBaseURL
  .replace(/^http:\/\/localhost(?=:\d+)/, "http://[::1]")
  .replace(/\/+$/, "");

const api = axios.create({
  baseURL,
  timeout: 5000,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem("jeevapulse.accessToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
