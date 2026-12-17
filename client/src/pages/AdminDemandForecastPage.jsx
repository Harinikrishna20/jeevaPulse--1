import { useEffect, useState } from "react";
import api from "../services/api.js";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";

const componentNames = {
  whole_blood: "Whole blood",
  packed_red_blood_cells: "Packed red blood cells",
  platelets: "Platelets",
  plasma: "Plasma",
};

function AdminDemandForecastPage() {
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get("/admin/demand-forecast")
      .then(({ data }) => {
        if (active) {
          setForecast(data);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError, "Could not load demand trends."));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">ADMINISTRATION · EXPERIMENTAL</span>
          <h1>Demand outlook</h1>
          <p>System-wide, aggregated request trends. These estimates are not medical advice, inventory directions, or emergency alerts.</p>
        </div>
      </div>

      <FormMessage>{error}</FormMessage>
      {loading ? (
        <div className="empty-panel">Calculating demand trends…</div>
      ) : forecast?.items.length === 0 ? (
        <div className="empty-panel">
          <strong>Not enough request history yet</strong>
          <span>A category appears after at least {forecast.minimumRequestCount} requests in the past {forecast.historyDays} days.</span>
        </div>
      ) : forecast && (
        <>
          <p className="forecast-method-note">
            Baseline for the next {forecast.forecastDays} days is the requested units from the past {forecast.historyDays} days divided by four.
            Trend compares the latest week with the prior three-week weekly average. All requests count, including those later cancelled. Categories with fewer than {forecast.minimumRequestCount} requests are hidden.
          </p>
          <div className="demand-forecast-list">
            {forecast.items.map((item) => (
              <article className="admin-organization-card demand-forecast-card" key={`${item.bloodGroup}-${item.component}`}>
                <div className="admin-organization-heading">
                  <div>
                    <span className="section-kicker">{item.bloodGroup} · {componentNames[item.component]}</span>
                    <h2>Estimated next {forecast.forecastDays} days</h2>
                  </div>
                  <span className={`demand-trend ${item.trend}`}>{item.trend}</span>
                </div>
                <strong className="demand-forecast-value">{item.forecastUnitsNextSevenDays} units</strong>
                <dl className="admin-organization-facts">
                  <div><dt>Requests in history</dt><dd>{item.historicalRequestCount}</dd></div>
                  <div><dt>Units in history</dt><dd>{item.historicalUnits}</dd></div>
                  <div>
                    <dt>Recent weekly change</dt>
                    <dd>{item.trendChangePercent === null
                      ? "No previous weekly baseline"
                      : `${item.trendChangePercent > 0 ? "+" : ""}${item.trendChangePercent}%`}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
          <p className="forecast-generated-at">Generated {new Date(forecast.generatedAt).toLocaleString()}. This baseline is experimental and does not replace professional judgment.</p>
        </>
      )}
    </main>
  );
}

export default AdminDemandForecastPage;
