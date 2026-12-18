import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import HospitalDocumentManager from "../components/HospitalDocumentManager.jsx";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";
import api from "../services/api.js";
import "./admin-ai-intelligence.css";

const sections = [
  ["overview", "AI Overview"],
  ["hospitals", "Hospital Verification Assistant"],
  ["requests", "Blood Request Verification"],
  ["risks", "Fraud and Risk Detection"],
  ["insights", "AI Insights"],
  ["chat", "AI Admin Chat Assistant"],
  ["history", "Verification History"],
];

function AdminAIIntelligencePage() {
  const [section, setSection] = useState("overview");
  const [payload, setPayload] = useState(null);
  const [selectedHospitalId, setSelectedHospitalId] = useState("");
  const [hospitalReason, setHospitalReason] = useState("");
  const [question, setQuestion] = useState("");
  const [chatItems, setChatItems] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState("");

  const loadSection = useCallback(async () => {
    setLoading(true);
    setError("");
    const endpoints = {
      overview: "/admin/ai/overview",
      hospitals: "/admin/ai/hospitals",
      requests: "/admin/ai/blood-requests",
      risks: "/admin/ai/risks",
      insights: "/admin/ai/insights",
      history: "/admin/ai/history",
    };
    try {
      if (section !== "chat") {
        const { data } = await api.get(endpoints[section]);
        setPayload(data);
        if (section === "hospitals" && data.items.length > 0) {
          setSelectedHospitalId((current) => data.items.some((item) => item.id === current)
            ? current
            : String(data.items[0].id));
        }
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load AI Intelligence data."));
    } finally {
      setLoading(false);
    }
  }, [section]);

  useEffect(() => {
    loadSection();
  }, [loadSection]);

  const hospitals = section === "hospitals" ? payload?.items || [] : [];
  const selectedHospital = hospitals.find((item) => String(item.id) === selectedHospitalId);

  async function analyzeHospital(hospital) {
    setWorking(`hospital-${hospital.id}`);
    setError("");
    setMessage("");
    try {
      const { data } = await api.post(`/admin/ai/hospitals/${hospital.id}/analyze`, {}, { timeout: 35000 });
      setPayload((current) => ({
        ...current,
        items: current.items.map((item) => String(item.id) === String(hospital.id)
          ? {
            ...item,
            latestAnalysis: data.analysis,
          }
          : item),
      }));
      if (data.analysis.status === "completed") {
        setMessage("Gemini analysis completed. Human administrator review is still required.");
      } else {
        setError(data.serviceMessage || "AI analysis is pending. No AI verification result was produced.");
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not analyze this hospital."));
    } finally {
      setWorking("");
    }
  }

  async function decideHospital(hospital, decision) {
    const reason = hospitalReason.trim();
    if (decision !== "approve" && reason.length < 10) {
      setError("Enter a reason of at least 10 characters for rejection or additional-document requests.");
      return;
    }
    if (decision === "approve"
      && !window.confirm(`Approve ${hospital.hospitalName}? Confirm that you reviewed the evidence and independently checked appropriate trusted sources. AI does not approve hospitals.`)) {
      return;
    }
    setWorking(`decision-${hospital.id}`);
    setError("");
    setMessage("");
    try {
      await api.patch(`/admin/hospitals/${hospital.id}/decision`, {
        decision,
        ...(reason ? { reason } : {}),
      });
      setMessage(decision === "approve"
        ? `${hospital.hospitalName} approved. Account activation remains a separate admin control.`
        : decision === "reject"
          ? `${hospital.hospitalName} rejected. The decision was recorded in the admin audit log.`
          : `Additional information requested from ${hospital.hospitalName}.`);
      setHospitalReason("");
      await loadSection();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not save the hospital decision."));
    } finally {
      setWorking("");
    }
  }

  async function analyzeRequest(item) {
    setWorking(`request-${item.id}`);
    setError("");
    setMessage("");
    try {
      const { data } = await api.post(`/admin/ai/blood-requests/${item.id}/analyze`, {}, { timeout: 35000 });
      setPayload((current) => ({
        ...current,
        items: current.items.map((request) => request.id === item.id
          ? { ...request, latestAnalysis: data.analysis }
          : request),
      }));
      if (data.analysis.status === "completed") {
        setMessage("Gemini analysis completed. Review the request as a human administrator.");
      } else {
        setError(data.serviceMessage || "AI analysis is pending. Rule checks are available for human review.");
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not analyze this request."));
    } finally {
      setWorking("");
    }
  }

  async function askAssistant(event) {
    event.preventDefault();
    const asked = question.trim();
    if (!asked) {
      return;
    }
    setWorking("chat");
    setError("");
    try {
      const { data } = await api.post("/admin/ai/chat", { question: asked }, { timeout: 35000 });
      setChatItems((current) => [...current, data]);
      setQuestion("");
    } catch (requestError) {
      setError(getErrorMessage(requestError, "The AI assistant could not retrieve an answer."));
    } finally {
      setWorking("");
    }
  }

  return (
    <main className="workspace-page admin-ai-page">
      <header className="workspace-heading admin-ai-heading">
        <div>
          <span className="section-kicker">ADMINISTRATION · AI INTELLIGENCE</span>
          <h1>AI Intelligence</h1>
          <p>Evidence-led review support. AI findings are advisory; authorized administrators retain every approval decision.</p>
        </div>
        <span className="admin-ai-live"><i /> Live MongoDB data</span>
      </header>
      <nav className="admin-ai-tabs" aria-label="AI Intelligence sections">
        {sections.map(([key, label]) => (
          <button
            className={section === key ? "is-active" : ""}
            type="button"
            key={key}
            aria-current={section === key ? "page" : undefined}
            onClick={() => {
              setSection(key);
              setPayload(null);
              setError("");
              setMessage("");
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <FormMessage>{error}</FormMessage>
      <FormMessage success>{message}</FormMessage>
      {loading ? (
        <div className="admin-ai-loading">Retrieving authorized platform data…</div>
      ) : (
        <>
          {section === "overview" && <OverviewPanel data={payload} />}
          {section === "hospitals" && (
            <HospitalPanel
              hospitals={hospitals}
              selected={selectedHospital}
              selectedId={selectedHospitalId}
              setSelectedId={setSelectedHospitalId}
              reason={hospitalReason}
              setReason={setHospitalReason}
              working={working}
              onAnalyze={analyzeHospital}
              onDecision={decideHospital}
            />
          )}
          {section === "requests" && (
            <RequestPanel items={payload?.items || []} working={working} onAnalyze={analyzeRequest} />
          )}
          {section === "risks" && <RiskPanel data={payload} />}
          {section === "insights" && <InsightsPanel data={payload} />}
          {section === "chat" && (
            <ChatPanel
              items={chatItems}
              question={question}
              setQuestion={setQuestion}
              working={working}
              onSubmit={askAssistant}
            />
          )}
          {section === "history" && <HistoryPanel items={payload?.items || []} />}
        </>
      )}
    </main>
  );
}

function OverviewPanel({ data }) {
  const metrics = data?.metrics || {};
  const cards = [
    ["Hospitals awaiting verification", metrics.pendingHospitals],
    ["Blood requests awaiting review", metrics.pendingRequests],
    ["Hospitals missing license documents", metrics.hospitalsMissingRegistrationDocuments],
    ["Risk reports needing attention", metrics.flaggedAnalyses],
    ["Low inventory batches", metrics.lowInventoryBatches],
    ["Requests created today", metrics.todayRequests],
  ];
  return (
    <section className="admin-ai-section">
      <div className="admin-ai-card-grid">
        {cards.map(([label, value]) => <article className="admin-ai-glass-card admin-ai-metric" key={label}>
          <span>{label}</span><strong>{value ?? "—"}</strong>
        </article>)}
      </div>
      <p className="admin-ai-disclaimer">{data?.note || "Counts use actual non-demo MongoDB records. AI recommendations never approve or reject."}</p>
      <div className="admin-ai-card-grid">
        <article className="admin-ai-glass-card">
          <span className="section-kicker">WORKFLOW</span>
          <h2>Hospital verification</h2>
          <p>Review submitted information, inspect privately stored documents, compare extracted details, and make the final decision.</p>
        </article>
        <article className="admin-ai-glass-card">
          <span className="section-kicker">WORKFLOW</span>
          <h2>Blood request review</h2>
          <p>Completeness and duplicate signals support human review. Emergency requests with missing details are flagged, never automatically rejected.</p>
        </article>
      </div>
    </section>
  );
}

function HospitalPanel({ hospitals, selected, selectedId, setSelectedId, reason, setReason, working, onAnalyze, onDecision }) {
  return (
    <section className="admin-ai-section">
      {hospitals.length === 0 ? (
        <div className="admin-ai-glass-card"><h2>No hospitals awaiting verification</h2><p>New hospital submissions will appear here.</p></div>
      ) : (
        <div className="admin-ai-review-layout">
          <aside className="admin-ai-review-list">
            <h2>Pending hospitals</h2>
            {hospitals.map((hospital) => (
              <button
                type="button"
                key={hospital.id}
                className={String(hospital.id) === selectedId ? "is-selected" : ""}
                onClick={() => setSelectedId(String(hospital.id))}
              >
                <strong>{hospital.hospitalName}</strong>
                <span>{hospital.documentCount} document(s) · {hospital.city || "City not provided"}</span>
              </button>
            ))}
          </aside>
          {selected && (
            <div className="admin-ai-review-detail">
              <article className="admin-ai-glass-card">
                <div className="admin-ai-card-heading">
                  <div><span className="section-kicker">HUMAN REVIEW REQUIRED</span><h2>{selected.hospitalName}</h2></div>
                  <span className={`admin-ai-risk ${selected.latestAnalysis?.riskLevel || "unknown"}`}>{selected.latestAnalysis?.riskLevel || "not analyzed"}</span>
                </div>
                <dl className="admin-ai-facts">
                  <div><dt>Official email</dt><dd>{selected.officialEmail || "Missing"}</dd></div>
                  <div><dt>Contact</dt><dd>{selected.contactNumber || "Missing"}</dd></div>
                  <div><dt>Address</dt><dd>{selected.address || "Missing"}</dd></div>
                  <div><dt>City</dt><dd>{selected.city || "Missing"}</dd></div>
                  <div><dt>Registration number</dt><dd>{selected.registrationNumber || "Not provided"}</dd></div>
                  <div><dt>Account state</dt><dd>{selected.isActive ? "Active for document upload" : "Inactive"}</dd></div>
                </dl>
                <HospitalDocumentManager basePath={`/admin/hospitals/${selected.id}`} />
                <div className="admin-ai-actions">
                  <button className="button button-primary" type="button" disabled={Boolean(working)} onClick={() => onAnalyze(selected)}>
                    {working === `hospital-${selected.id}` ? "Analyzing…" : "Run Gemini document analysis"}
                  </button>
                  {selected.latestAnalysis && <AnalysisReport analysis={selected.latestAnalysis} />}
                </div>
              </article>
              <article className="admin-ai-glass-card">
                <h3>Administrator decision</h3>
                <p>AI and rule checks are advisory only. Approval requires your independent review.</p>
                <label className="form-field">
                  <span>Reason for rejection or additional documents (required for those actions)</span>
                  <textarea rows="3" maxLength="500" value={reason} onChange={(event) => setReason(event.target.value)} />
                </label>
                <div className="admin-ai-actions">
                  <button className="button button-primary" type="button" disabled={Boolean(working)} onClick={() => onDecision(selected, "approve")}>Approve hospital</button>
                  <button className="button button-secondary" type="button" disabled={Boolean(working)} onClick={() => onDecision(selected, "request_documents")}>Request documents</button>
                  <button className="button button-danger" type="button" disabled={Boolean(working)} onClick={() => onDecision(selected, "reject")}>Reject</button>
                </div>
              </article>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function RequestPanel({ items, working, onAnalyze }) {
  if (items.length === 0) {
    return <section className="admin-ai-glass-card"><h2>No pending blood requests</h2><p>Requests requiring review will appear here.</p></section>;
  }
  return (
    <section className="admin-ai-section admin-ai-record-list">
      {items.map((item) => (
        <article className="admin-ai-glass-card" key={item.id}>
          <div className="admin-ai-card-heading">
            <div><span className="section-kicker">{item.priority} · {item.workflowStatus.replaceAll("_", " ")}</span>
              <h2>{item.bloodGroup} {item.component.replaceAll("_", " ")} · {item.quantity} unit(s)</h2></div>
            <span className={`admin-ai-risk ${item.latestAnalysis?.riskLevel || "unknown"}`}>{item.latestAnalysis?.riskLevel || "not analyzed"}</span>
          </div>
          <dl className="admin-ai-facts">
            <div><dt>Hospital</dt><dd>{item.hospitalName || "No hospital selected"}</dd></div>
            <div><dt>City</dt><dd>{item.city || "Not provided"}</dd></div>
            <div><dt>Required by</dt><dd>{item.requiredBy ? new Date(item.requiredBy).toLocaleString() : "Not specified"}</dd></div>
            <div><dt>Submitted</dt><dd>{new Date(item.createdAt).toLocaleString()}</dd></div>
          </dl>
          {item.latestAnalysis && <AnalysisReport analysis={item.latestAnalysis} />}
          <div className="admin-ai-actions">
            <button className="button button-primary" type="button" disabled={Boolean(working)} onClick={() => onAnalyze(item)}>
              {working === `request-${item.id}` ? "Analyzing…" : "Run request analysis"}
            </button>
            <Link className="button button-secondary" to={`/requests/${item.id}`}>Open request review</Link>
          </div>
        </article>
      ))}
    </section>
  );
}

function AnalysisReport({ analysis }) {
  const rules = analysis.ruleAssessment || {};
  const ai = analysis.aiAssessment;
  return (
    <div className="admin-ai-report">
      <div className="admin-ai-report-heading">
        <strong>{rules.recommendation || analysis.recommendation || "Human review"}</strong>
        <span>{analysis.provider === "gemini" ? "Gemini + rule checks" : "Rule checks only"} · {analysis.status}</span>
      </div>
      {rules.summary && <p>{rules.summary}</p>}
      {ai?.summary && <p>{ai.summary}</p>}
      {rules.completenessScore !== undefined && <p>Completeness score: <strong>{rules.completenessScore}%</strong></p>}
      {rules.missingInformation?.length > 0 && <p>Missing: {rules.missingInformation.join(", ")}</p>}
      {rules.inconsistencies?.length > 0 && (
        <ul>{rules.inconsistencies.map((item) => <li key={`${item.field}-${item.documentValue}`}>{item.field}: submitted “{item.submittedValue}”, document “{item.documentValue}”</li>)}</ul>
      )}
      {rules.suspiciousIndicators?.length > 0 && <ul>{rules.suspiciousIndicators.map((item) => <li key={item}>{item}</li>)}</ul>}
      {rules.unusualActivityIndicators?.length > 0 && <ul>{rules.unusualActivityIndicators.map((item) => <li key={item}>{item}</li>)}</ul>}
      {ai?.extractedFields && <p>Document fields extracted: {Object.entries(ai.extractedFields).filter(([, value]) => value).map(([field, value]) => `${field}: ${value}`).join(" · ") || "No fields extracted"}</p>}
      {analysis.failureCode && <p className="admin-ai-warning">{analysis.failureCode === "not_configured"
        ? "Gemini is not configured; no AI document analysis was performed."
        : analysis.failureCode === "documents_missing"
          ? "Upload a registration/license document before running document AI."
          : "Gemini analysis failed. This report contains only rule checks; human review is still required."}</p>}
      <p className="admin-ai-disclaimer">Not a legal verification or an automated approval.</p>
    </div>
  );
}

function RiskPanel({ data }) {
  return (
    <section className="admin-ai-section">
      <p className="admin-ai-disclaimer">{data?.note || "Risk indicators are review leads, not proof of fraud. Investigate before taking action."}</p>
      {(data?.alerts || []).length === 0 ? (
        <div className="admin-ai-glass-card"><h2>No risk signals found</h2><p>Signals are derived from available analysis and recent registration patterns.</p></div>
      ) : (
        <div className="admin-ai-record-list">
          {data.alerts.map((alert) => (
            <article className="admin-ai-glass-card" key={alert.id}>
              <div className="admin-ai-card-heading">
                <div><span className="section-kicker">{alert.targetType.replaceAll("_", " ")}</span><h2>{alert.recommendation.replaceAll("_", " ")}</h2></div>
                <span className={`admin-ai-risk ${alert.riskLevel}`}>{alert.riskLevel}</span>
              </div>
              <ul>{alert.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
              <p className="admin-ai-disclaimer">{new Date(alert.createdAt).toLocaleString()} · Human investigation only</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function InsightsPanel({ data }) {
  return (
    <section className="admin-ai-section admin-ai-card-grid">
      <article className="admin-ai-glass-card">
        <span className="section-kicker">LAST 30 DAYS · MONGODB</span><h2>Blood demand</h2>
        {data?.bloodDemand?.length ? <ul>{data.bloodDemand.map((item) => <li key={item.bloodGroup}>{item.bloodGroup}: {item.requestCount} request(s), {item.requestedUnits} units</li>)}</ul> : <p>No request history in this period.</p>}
      </article>
      <article className="admin-ai-glass-card">
        <span className="section-kicker">LIVE INVENTORY · THRESHOLD {data?.threshold ?? "—"}</span><h2>Low stock</h2>
        {data?.lowInventory?.length ? <ul>{data.lowInventory.map((item) => <li key={`${item.bloodGroup}-${item.component}`}>{item.bloodGroup} {item.component.replaceAll("_", " ")}: {item.availableUnits} units across {item.batchCount} batch(es)</li>)}</ul> : <p>No non-expired inventory batches are currently below the configured threshold.</p>}
      </article>
      <article className="admin-ai-glass-card admin-ai-insights-urgent">
        <span className="section-kicker">OPEN PRIORITY REQUESTS</span><h2>Urgent attention</h2>
        {data?.urgentRequests?.length ? <ul>{data.urgentRequests.map((item, index) => <li key={`${item.bloodGroup}-${item.createdAt}-${index}`}>{item.priority} · {item.bloodGroup} · {item.quantity} units · {item.hospitalName || item.city}</li>)}</ul> : <p>No open urgent or emergency requests.</p>}
      </article>
    </section>
  );
}

function ChatPanel({ items, question, setQuestion, working, onSubmit }) {
  return (
    <section className="admin-ai-section admin-ai-chat">
      <div className="admin-ai-glass-card">
        <span className="section-kicker">GEMINI INTENT · LIVE DATABASE TOOLS</span>
        <h2>Ask about current platform operations</h2>
        <p>Gemini classifies the question; approved backend queries retrieve the facts. The model never invents or directly supplies statistics.</p>
        <div className="admin-ai-suggestions">
          {["How many hospitals are awaiting verification?", "Show all pending blood requests.", "Which hospitals have low blood inventory?", "Which blood groups have the highest demand?", "Show requests requiring urgent attention.", "Summarize today's platform activity.", "Show suspicious activity alerts."].map((suggestion) => (
            <button type="button" key={suggestion} onClick={() => setQuestion(suggestion)}>{suggestion}</button>
          ))}
        </div>
        <form className="admin-ai-chat-form" onSubmit={onSubmit}>
          <label className="form-field" htmlFor="adminAiQuestion"><span>Your question</span>
            <input id="adminAiQuestion" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength="400" placeholder="Ask a supported admin question" required />
          </label>
          <button className="button button-primary" type="submit" disabled={Boolean(working)}>{working === "chat" ? "Querying…" : "Ask assistant"}</button>
        </form>
      </div>
      {items.map((item, index) => (
        <article className="admin-ai-glass-card admin-ai-chat-answer" key={`${item.generatedAt}-${index}`}>
          <span className="section-kicker">{item.intent.replaceAll("_", " ")} · {new Date(item.generatedAt).toLocaleString()}</span>
          <h3>{item.question}</h3>
          <p>{item.answer}</p>
          {Array.isArray(item.facts) ? (
            <ul>{item.facts.map((fact, factIndex) => <li key={fact.targetId || fact.bloodGroup || factIndex}>{Object.entries(fact).map(([key, value]) => `${key}: ${value ?? "—"}`).join(" · ")}</li>)}</ul>
          ) : (
            <dl className="admin-ai-facts">{Object.entries(item.facts || {}).map(([key, value]) => <div key={key}><dt>{key.replaceAll(/([A-Z])/g, " $1")}</dt><dd>{value}</dd></div>)}</dl>
          )}
          <small>{item.source}</small>
        </article>
      ))}
    </section>
  );
}

function HistoryPanel({ items }) {
  return (
    <section className="admin-ai-section admin-ai-record-list">
      {items.length === 0 ? (
        <div className="admin-ai-glass-card"><h2>No verification history yet</h2><p>AI analysis and administrator actions will be recorded here.</p></div>
      ) : items.map((item) => (
        <article className="admin-ai-glass-card admin-ai-history-item" key={`${item.type}-${item.id}`}>
          <div>
            <span className="section-kicker">{item.type === "analysis" ? `${item.provider} analysis · ${item.targetType}` : item.action?.replaceAll("_", " ")}</span>
            <h2>{item.recommendation || `${item.fromValue || "created"} → ${item.toValue}`}</h2>
            <p>{item.actor ? `Administrator: ${item.actor} · ` : ""}{item.status || "Recorded"} · {new Date(item.createdAt).toLocaleString()}</p>
          </div>
          {item.targetType === "blood_request" && <Link className="button button-secondary" to={`/requests/${item.targetId}`}>Open request</Link>}
          {item.targetType === "hospital" && <span>Hospital {String(item.targetId).slice(-6)}</span>}
        </article>
      ))}
    </section>
  );
}

export default AdminAIIntelligencePage;
