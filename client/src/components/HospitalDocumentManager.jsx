import { useCallback, useEffect, useState } from "react";
import api from "../services/api.js";
import { FormMessage, getErrorMessage } from "./FormControls.jsx";
import "./hospital-document-manager.css";

function HospitalDocumentManager({ basePath, title = "Verification documents", readOnly = false }) {
  const [documents, setDocuments] = useState([]);
  const [category, setCategory] = useState("registration_license");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(`${basePath}/documents`);
      setDocuments(data.documents);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load verification documents."));
    } finally {
      setLoading(false);
    }
  }, [basePath]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  async function uploadDocuments(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const files = Array.from(new FormData(form).getAll("documents"))
      .filter((file) => file instanceof File && file.size > 0);
    if (files.length === 0) {
      setError("Choose at least one PDF, JPEG, or PNG document.");
      return;
    }
    const formData = new FormData();
    files.forEach((file) => formData.append("documents", file));
    setWorking(true);
    setError("");
    setMessage("");
    try {
      await api.post(`${basePath}/documents?category=${category}`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      form.reset();
      setMessage(`${files.length} document(s) uploaded to private hospital storage.`);
      await loadDocuments();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not upload the documents."));
    } finally {
      setWorking(false);
    }
  }

  async function downloadDocument(item) {
    setError("");
    try {
      const { data } = await api.get(`${basePath}/documents/${item.id}`, { responseType: "blob" });
      const objectUrl = URL.createObjectURL(data);
      const anchor = window.document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = item.originalName;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not download this document."));
    }
  }

  return (
    <section className="hospital-document-manager">
      <div className="hospital-document-heading">
        <div>
          <span className="section-kicker">PRIVATE DOCUMENT STORAGE</span>
          <h3>{title}</h3>
          <p>Only authorized administrators and this hospital account can access these files.</p>
        </div>
      </div>
      <FormMessage>{error}</FormMessage>
      <FormMessage success>{message}</FormMessage>
      {!readOnly && (
        <form className="hospital-document-upload" onSubmit={uploadDocuments}>
          <label className="form-field" htmlFor={`document-category-${basePath.replace(/\W/g, "-")}`}>
            <span>Document category</span>
            <select
              id={`document-category-${basePath.replace(/\W/g, "-")}`}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="registration_license">Registration or license</option>
              <option value="supporting">Supporting documents</option>
            </select>
          </label>
          <label className="form-field">
            <span>PDF, JPEG, or PNG · up to 3 files · 5 MB each</span>
            <input name="documents" type="file" accept="application/pdf,image/jpeg,image/png" multiple required />
          </label>
          <button className="button button-primary" type="submit" disabled={working}>
            {working ? "Uploading…" : "Upload documents"}
          </button>
        </form>
      )}
      {loading ? (
        <p className="hospital-document-empty">Loading documents…</p>
      ) : documents.length === 0 ? (
        <p className="hospital-document-empty">No verification documents have been uploaded.</p>
      ) : (
        <ul className="hospital-document-list">
          {documents.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.originalName}</strong>
                <span>{item.category.replaceAll("_", " ")} · {(item.size / 1024).toFixed(0)} KB · {new Date(item.createdAt).toLocaleDateString()}</span>
              </div>
              <button className="button button-secondary" type="button" onClick={() => downloadDocument(item)}>
                Download
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default HospitalDocumentManager;
