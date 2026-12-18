import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "../services/api.js";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";

const series = [
  ["donors", "New donors", "#c83442"],
  ["requests", "Requests", "#283f62"],
  ["emergencies", "Emergency requests", "#e28a35"],
  ["donations", "Completed donation records", "#43815a"],
];

const metricLabels = [
  ["totalDonors", "Registered donors"],
  ["activeDonors", "Active donor accounts"],
  ["availableDonors", "Available donor profiles"],
  ["totalRequests", "Blood requests"],
  ["pendingRequests", "Open / in-progress requests"],
  ["emergencyRequests", "Active emergency requests"],
  ["donorResponses", "Donor responses"],
  ["inProgressRequests", "Requests in progress"],
  ["fulfilledRequests", "Fulfilled requests"],
  ["completedDonations", "Verified donation records in period"],
  ["registeredHospitals", "Hospital accounts"],
  ["registeredBloodBanks", "Blood-bank accounts"],
  ["activeVolunteers", "Active volunteer accounts"],
  ["inventoryBatches", "Inventory batches"],
];

function AdminAnalyticsPage() {
  const [period, setPeriod] = useState("7d");
  const [scope, setScope] = useState("real");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestSequence = useRef(0);

  const loadAnalytics = useCallback(async () => {
    const requestId = requestSequence.current + 1;
    requestSequence.current = requestId;
    setLoading(true);
    setError("");
    setAnalytics(null);
    const params = new URLSearchParams({ period, scope });
    if (period === "custom") {
      params.set("startDate", startDate);
      params.set("endDate", endDate);
    }

    try {
      const { data } = await api.get(`/admin/analytics?${params.toString()}`);
      if (requestId === requestSequence.current) {
        setAnalytics(data);
      }
    } catch (requestError) {
      if (requestId === requestSequence.current) {
        setError(getErrorMessage(requestError, "Could not load analytics."));
      }
    } finally {
      if (requestId === requestSequence.current) {
        setLoading(false);
      }
    }
  }, [endDate, period, scope, startDate]);

  useEffect(() => {
    if (period === "custom" && (!startDate || !endDate)) {
      requestSequence.current += 1;
      setAnalytics(null);
      setError("");
      setLoading(false);
      return;
    }
    loadAnalytics();
    return () => {
      requestSequence.current += 1;
    };
  }, [loadAnalytics, period, startDate, endDate]);

  const hasDailyActivity = useMemo(() => analytics?.daily.some((day) => (
    day.donors + day.requests + day.emergencies + day.donations > 0
  )), [analytics]);

  function changePeriod(event) {
    setPeriod(event.target.value);
  }

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">ADMINISTRATION · MONGODB ANALYTICS</span>
          <h1>Platform analytics</h1>
          <p>Database-backed activity and totals. No estimated or client-hardcoded counts are used.</p>
        </div>
      </div>

      <div className="filter-panel analytics-filters">
        <label className="form-field" htmlFor="analyticsPeriod">
          <span>Date range</span>
          <select id="analyticsPeriod" value={period} onChange={changePeriod}>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="custom">Custom range</option>
          </select>
        </label>
        {period === "custom" && (
          <>
            <label className="form-field" htmlFor="analyticsStart">
              <span>Start date</span>
              <input id="analyticsStart" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
            </label>
            <label className="form-field" htmlFor="analyticsEnd">
              <span>End date</span>
              <input id="analyticsEnd" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
            </label>
          </>
        )}
        <label className="form-field" htmlFor="analyticsScope">
          <span>Data scope</span>
          <select id="analyticsScope" value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="all">All records</option>
            <option value="real">Exclude fictional demo records</option>
            <option value="demo">Fictional demo records only</option>
          </select>
        </label>
      </div>

      {scope !== "real" && (
        <div className="demo-data-banner" role="note">
          Demo Data – Fictional Records are included{scope === "demo" ? " exclusively" : ""}. These figures are not claims about real-world usage, donations, emergencies, or available blood.
        </div>
      )}
      <FormMessage>{error}</FormMessage>

      {loading ? (
        <div className="empty-panel">Calculating database-backed analytics…</div>
      ) : analytics ? (
        <>
          <p className="form-hint analytics-date-note">
            Activity window: {new Date(analytics.range.start).toLocaleDateString()} – {new Date(analytics.range.end).toLocaleDateString()} · Scope: {scope === "all" ? "all records" : scope === "demo" ? "fictional demo records" : "non-demo records"} · Generated {new Date(analytics.generatedAt).toLocaleString()}
          </p>

          <section aria-label="Platform totals" className="analytics-metric-grid">
            {metricLabels.map(([key, label]) => (
              <article className="analytics-metric-card" key={key}>
                <span>{label}</span>
                <strong>{analytics.metrics[key].toLocaleString()}</strong>
              </article>
            ))}
          </section>

          <section className="analytics-panel">
            <div className="section-header-row">
              <div><span className="section-kicker">SELECTED PERIOD</span><h2>Daily activity</h2></div>
            </div>
            <dl className="analytics-period-totals">
              <div><dt>New donors</dt><dd>{analytics.rangeMetrics.newDonors}</dd></div>
              <div><dt>Requests</dt><dd>{analytics.rangeMetrics.requests}</dd></div>
              <div><dt>Emergency requests</dt><dd>{analytics.rangeMetrics.emergencyRequests}</dd></div>
              <div><dt>Donor responses</dt><dd>{analytics.rangeMetrics.donorResponses}</dd></div>
              <div><dt>Completed donation records</dt><dd>{analytics.rangeMetrics.completedDonations}</dd></div>
              <div><dt>Volunteer activities</dt><dd>{analytics.rangeMetrics.volunteerActivities}</dd></div>
            </dl>
            {!hasDailyActivity ? (
              <div className="empty-panel"><strong>No activity in this range</strong><span>Choose another date window or data scope.</span></div>
            ) : (
              <DailyActivityChart days={analytics.daily} />
            )}
          </section>

          <div className="analytics-two-column">
            <section className="analytics-panel">
              <div className="section-header-row">
                <div><span className="section-kicker">REQUESTED UNITS</span><h2>Blood-group demand</h2></div>
              </div>
              {analytics.bloodGroupDemand.length === 0 ? (
                <div className="empty-panel">No blood requests in this period.</div>
              ) : (
                <div className="analytics-bar-list">
                  {analytics.bloodGroupDemand.map((item) => {
                    const maximum = Math.max(...analytics.bloodGroupDemand.map((entry) => entry.requestedUnits), 1);
                    return (
                      <div className="analytics-bar-row" key={item.bloodGroup}>
                        <strong>{item.bloodGroup}</strong>
                        <span className="analytics-bar-track"><span style={{ width: `${(item.requestedUnits / maximum) * 100}%` }} /></span>
                        <span>{item.requestedUnits} units · {item.requestCount} requests</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
            <section className="analytics-panel">
              <div className="section-header-row">
                <div><span className="section-kicker">ORGANIZATION ACTIVITY</span><h2>Hospital requests</h2></div>
              </div>
              {analytics.hospitalActivity.length === 0 ? (
                <div className="empty-panel">No organization requests in this period.</div>
              ) : (
                <div className="analytics-table">
                  {analytics.hospitalActivity.map((item) => (
                    <div className="analytics-table-row" key={item.organizationName}>
                      <strong>{item.organizationName}</strong>
                      <span>{item.requestCount} requests · {item.requestedUnits} units · {item.emergencyCount} emergency</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="analytics-panel">
            <div className="section-header-row">
              <div><span className="section-kicker">MONGODB RECORDS</span><h2>Recent platform activity</h2></div>
            </div>
            {analytics.recentActivity.length === 0 ? (
              <div className="empty-panel">No recent records in the selected window.</div>
            ) : (
              <ol className="analytics-activity-list">
                {analytics.recentActivity.map((item, index) => (
                  <li key={`${item.resourceType}-${item.resourceId}-${item.timestamp}-${index}`}>
                    <div>
                      <span className="section-kicker">{item.category.replaceAll("_", " ")}</span>
                      {item.isDemo && <span className="demo-record-badge">DEMO · FICTIONAL</span>}
                      <p>{item.description}</p>
                      {item.status && <span className="request-status">{String(item.status).replaceAll("_", " ")}</span>}
                    </div>
                    <time dateTime={item.timestamp}>{new Date(item.timestamp).toLocaleString()}</time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      ) : period === "custom" && !error ? (
        <div className="empty-panel">Choose both a start and end date to view analytics.</div>
      ) : null}
    </main>
  );
}

function DailyActivityChart({ days }) {
  const width = 720;
  const height = 260;
  const left = 38;
  const right = 12;
  const top = 14;
  const bottom = 38;
  const max = Math.max(1, ...days.flatMap((day) => series.map(([key]) => day[key])));
  const x = (index) => left + (days.length <= 1 ? 0 : (index * (width - left - right)) / (days.length - 1));
  const y = (value) => height - bottom - (value / max) * (height - top - bottom);
  const labelIndexes = new Set([0, Math.floor((days.length - 1) / 2), days.length - 1]);

  return (
    <div className="analytics-chart-wrap">
      <div className="analytics-chart-legend">
        {series.map(([key, label, color]) => <span key={key}><i style={{ backgroundColor: color }} />{label}</span>)}
      </div>
      <svg className="analytics-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily donor registrations, requests, emergency requests, and completed donation records">
        {[0, 0.5, 1].map((fraction) => {
          const lineY = top + fraction * (height - top - bottom);
          return <line key={fraction} x1={left} x2={width - right} y1={lineY} y2={lineY} className="analytics-grid-line" />;
        })}
        {series.map(([key, label, color]) => (
          <g key={key}>
            <polyline
              fill="none"
              stroke={color}
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={days.map((day, index) => `${x(index)},${y(day[key])}`).join(" ")}
            />
            {days.map((day, index) => (
              <circle key={`${day.date}-${key}`} cx={x(index)} cy={y(day[key])} r="3" fill={color}>
                <title>{`${day.date}: ${day[key]} ${label.toLowerCase()}`}</title>
              </circle>
            ))}
          </g>
        ))}
        {days.map((day, index) => labelIndexes.has(index) && (
          <text key={day.date} x={x(index)} y={height - 10} textAnchor={index === 0 ? "start" : index === days.length - 1 ? "end" : "middle"} className="analytics-axis-label">
            {new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}
          </text>
        ))}
      </svg>
    </div>
  );
}

export default AdminAnalyticsPage;
