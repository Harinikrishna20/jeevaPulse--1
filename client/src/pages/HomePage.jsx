import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import HospitalAutocomplete from "../components/HospitalAutocomplete.jsx";
import api from "../services/api.js";
import "../home-page.css";

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

function HomePage({ requestDestination, userRole }) {
  const navigate = useNavigate();
  const [serviceStatus, setServiceStatus] = useState({
    loading: true,
    api: "unknown",
    database: "unknown",
  });
  const [platformSummary, setPlatformSummary] = useState({
    loading: true,
    error: false,
    data: null,
  });
  const [selectedGroup, setSelectedGroup] = useState("O+");

  useEffect(() => {
    let active = true;

    api.get("/health")
      .then(({ data }) => {
        if (active) {
          setServiceStatus({
            loading: false,
            api: data.status === "ok" ? "online" : "offline",
            database: data.database?.status || "unknown",
          });
        }
      })
      .catch(() => {
        if (active) {
          setServiceStatus({ loading: false, api: "offline", database: "unknown" });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    api.get("/public/summary")
      .then(({ data }) => {
        if (active) {
          setPlatformSummary({ loading: false, error: false, data });
        }
      })
      .catch(() => {
        if (active) {
          setPlatformSummary({ loading: false, error: true, data: null });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const bloodRequestUrl = `/requests?bloodGroup=${encodeURIComponent(selectedGroup)}`;
  const canBrowseRequests = ["user", "donor", "requester", "volunteer"].includes(userRole);
  const needsWorkspaceAccess = ["blood_bank"].includes(userRole)
    || (userRole === "hospital" && requestDestination === "/dashboard");
  const primaryActionLabel = canBrowseRequests
    ? "Find blood requests"
    : needsWorkspaceAccess
      ? "Open your workspace"
      : "Find a Blood Donor";
  const secondaryActionLabel = canBrowseRequests
    ? "Browse open requests"
    : needsWorkspaceAccess
      ? "Open your workspace"
      : "Request blood now";
  const secondaryActionDestination = canBrowseRequests || needsWorkspaceAccess
    ? requestDestination
    : "/requests/quick";

  return (
    <main className="jp-home" id="top">
      <section className="jp-hero" id="mission" aria-labelledby="jp-hero-title">
        <div className="jp-container jp-hero-grid">
          <div className="jp-hero-copy">
            <p className="jp-eyebrow"><span className="jp-eyebrow-pulse" /> BLOOD COORDINATION, CONNECTED</p>
            <h1 id="jp-hero-title">
              One Donation.
              <span>One Connection.</span>
              One More Life.
            </h1>
            <p className="jp-hero-description">
              Connecting blood donors, hospitals and patients through a smarter emergency blood
              coordination network. Because every second matters when a life is waiting.
            </p>
            <div className="jp-hero-actions">
              <Link className="jp-button jp-button-primary" to={requestDestination}>
                {primaryActionLabel} <span aria-hidden="true">↗</span>
              </Link>
              <Link className="jp-button jp-button-secondary" to={secondaryActionDestination}>
                {secondaryActionLabel} <span aria-hidden="true">→</span>
              </Link>
            </div>
            <p className="jp-hero-note">
              <span aria-hidden="true">✦</span>
              A self-reported blood group is not medical verification or a compatibility decision.
            </p>
          </div>

          <div className="jp-hero-visual" aria-label="Illustration of a connected blood donation network">
            <div className="jp-hero-orbit jp-hero-orbit-one" />
            <div className="jp-hero-orbit jp-hero-orbit-two" />
            <div className="jp-hero-glow" />
            <div className="jp-hero-drop">
              <svg viewBox="0 0 160 190" role="presentation" aria-hidden="true">
                <path d="M80 9C67 31 25 77 25 119a55 55 0 0 0 110 0C135 77 93 31 80 9Z" />
                <path className="jp-drop-shine" d="M54 111c2-17 14-34 25-47" />
                <path className="jp-drop-ecg" d="M38 122h25l9-15 14 31 11-22h25" />
              </svg>
            </div>
            <div className="jp-float-card jp-float-card-top">
              <span className="jp-float-icon" aria-hidden="true">+</span>
              <span><strong>People first</strong><small>Community powered</small></span>
            </div>
            <div className="jp-float-card jp-float-card-bottom">
              <span className="jp-live-dot" aria-hidden="true" />
              <span><strong>Care, coordinated</strong><small>Built for collaboration</small></span>
            </div>
            <div className="jp-live-panel" aria-live="polite">
              <div className="jp-live-panel-heading">
                <span className="jp-panel-icon" aria-hidden="true">⌁</span>
                <span><strong>Platform pulse</strong><small>Live service check</small></span>
              </div>
              <ServiceStatusRow
                label="API"
                value={serviceStatus.loading ? "Checking" : serviceStatus.api === "online" ? "Online" : "Unavailable"}
                state={serviceStatus.loading ? "loading" : serviceStatus.api}
              />
              <ServiceStatusRow
                label="Database"
                value={serviceStatus.loading
                  ? "Checking"
                  : serviceStatus.database === "connected"
                    ? "Connected"
                    : serviceStatus.database === "disconnected"
                      ? "Not connected"
                      : "Unknown"}
                state={serviceStatus.loading ? "loading" : serviceStatus.database === "connected" ? "online" : "offline"}
              />
            </div>
          </div>
        </div>
        <a className="jp-scroll-cue" href="#platform-data">
          <span /> Scroll to explore
        </a>
      </section>

      <section className="jp-bento-section jp-section" id="platform-data" aria-labelledby="jp-bento-title">
        <div className="jp-container">
          <div className="jp-section-heading">
            <p className="jp-eyebrow">A CLEARER PICTURE</p>
            <h2 id="jp-bento-title">The right signal.<br /><span>At the right moment.</span></h2>
            <p>One coordination space for donors, requesters and verified organizations—with private information kept where it belongs.</p>
          </div>

          <div className="jp-bento-grid">
            <article className="jp-glass-card jp-bento-request">
              <div className="jp-card-topline"><span>01 / REQUESTS</span><span className="jp-card-symbol" aria-hidden="true">↗</span></div>
              <div className="jp-request-card-content">
                <div>
                  <p className="jp-card-overline">Emergency coordination</p>
                  <h3>Every request deserves a clear response.</h3>
                  <p className="jp-card-copy">Request details stay private to participants. Current platform totals include verified live records only.</p>
                  <div className="jp-bento-metrics" aria-live="polite">
                    <MetricValue label="Active requests" value={getMetricValue(platformSummary, "activeRequests")} />
                    <MetricValue label="Emergency priority" value={getMetricValue(platformSummary, "emergencyRequests")} />
                  </div>
                </div>
                <div className="jp-request-preview" aria-hidden="true">
                  <span className="jp-request-preview-mark">!</span>
                  <span><i /><i /><i /></span>
                </div>
              </div>
              <Link className="jp-card-link" to="/requests">Open blood requests <span aria-hidden="true">→</span></Link>
            </article>

            <article className="jp-glass-card jp-bento-stock">
              <div className="jp-card-topline"><span>02 / AVAILABILITY</span><span className="jp-card-symbol" aria-hidden="true">◉</span></div>
              <p className="jp-card-overline">Blood inventory</p>
              <h3>Eight groups.<br />One connected view.</h3>
              <div className="jp-stock-groups" aria-label="Blood groups supported by JeevaPulse">
                {bloodGroups.map((group) => <span key={group}>{group}</span>)}
              </div>
              <p className="jp-card-footnote">Live stock counts are available to authorized facilities only.</p>
              <Link className="jp-card-link" to="/inventory">Facility inventory access <span aria-hidden="true">→</span></Link>
            </article>

            <article className="jp-glass-card jp-bento-donors" id="donor-network">
              <div className="jp-card-topline"><span>03 / DONOR NETWORK</span><span className="jp-card-symbol" aria-hidden="true">✳</span></div>
              <div className="jp-network-visual" aria-hidden="true">
                <span className="jp-network-node jp-network-node-center">+</span>
                <span className="jp-network-node jp-network-node-a">A</span>
                <span className="jp-network-node jp-network-node-b">B</span>
                <span className="jp-network-node jp-network-node-c">O</span>
                <span className="jp-network-line jp-network-line-a" />
                <span className="jp-network-line jp-network-line-b" />
                <span className="jp-network-line jp-network-line-c" />
              </div>
              <p className="jp-card-overline">People make the pulse</p>
              <h3>A community that can show up.</h3>
              <div className="jp-bento-metrics" aria-live="polite">
                <MetricValue label="Registered donors" value={getMetricValue(platformSummary, "registeredDonors")} />
                <MetricValue label="Marked available" value={getMetricValue(platformSummary, "availableDonors")} />
              </div>
              <p className="jp-card-copy">Donor profiles are private. A donor’s availability and suitability must be confirmed by the people involved.</p>
              <Link className="jp-card-link" to="/register">Join as a donor <span aria-hidden="true">→</span></Link>
            </article>

            <article className="jp-glass-card jp-bento-hospitals" id="hospital-network">
              <div className="jp-card-topline"><span>04 / FACILITY NETWORK</span><span className="jp-card-symbol" aria-hidden="true">⌖</span></div>
              <div className="jp-hospital-art" aria-hidden="true">
                <div className="jp-hospital-cross">+</div>
                <div className="jp-hospital-wave" />
              </div>
              <p className="jp-card-overline">Hospitals &amp; blood banks</p>
              <h3>Coordination built on verification.</h3>
              <div className="jp-bento-metrics">
                <MetricValue label="Verified facilities" value={getMetricValue(platformSummary, "verifiedFacilities")} />
              </div>
              <p className="jp-card-copy">Search verified facilities by organization name or city. Sensitive contact details remain private.</p>
              <Link className="jp-card-link" to="/hospitals">Open the facility directory <span aria-hidden="true">→</span></Link>
            </article>

            <article className="jp-glass-card jp-bento-match">
              <div className="jp-card-topline"><span>05 / SMART MATCHING</span><span className="jp-card-symbol" aria-hidden="true">⌘</span></div>
              <div className="jp-match-diagram" aria-hidden="true">
                <span className="jp-match-node jp-match-request">A+</span>
                <span className="jp-match-connector" />
                <span className="jp-match-node jp-match-person">●</span>
                <span className="jp-match-connector jp-match-connector-short" />
                <span className="jp-match-node jp-match-location">⌖</span>
              </div>
              <p className="jp-card-overline">Relevant information, not a medical verdict</p>
              <h3>Make the next step easier to find.</h3>
              <p className="jp-card-copy">Group and city can help organize a search. Healthcare professionals determine medical compatibility.</p>
            </article>

            <article className="jp-glass-card jp-bento-impact">
              <div className="jp-card-topline"><span>06 / COMMUNITY IMPACT</span><span className="jp-card-symbol" aria-hidden="true">♥</span></div>
              <div className="jp-impact-mark" aria-hidden="true">
                <svg viewBox="0 0 260 70">
                  <path d="M0 37h67l15-21 20 42 21-55 23 43 15-15h99" />
                </svg>
              </div>
              <p className="jp-card-overline">A story written together</p>
              <h3>Impact belongs to the people who make it.</h3>
              <div className="jp-bento-metrics" aria-live="polite">
                <MetricValue label="Verified donations" value={getMetricValue(platformSummary, "confirmedDonations")} />
                <MetricValue label="Fulfilled requests" value={getMetricValue(platformSummary, "fulfilledRequests")} />
              </div>
              <p className="jp-card-copy">Counts exclude fictional demo records and reveal no donor or patient identities.</p>
            </article>
          </div>
        </div>
      </section>

      <section className="jp-heartbeat-section" aria-labelledby="jp-heartbeat-title">
        <div className="jp-container jp-heartbeat-content">
          <p className="jp-eyebrow">A MOMENT THAT MATTERS</p>
          <h2 id="jp-heartbeat-title">Every heartbeat tells a story.<br /><span>Be someone’s reason to keep going.</span></h2>
          <div className="jp-ecg-wrap" aria-hidden="true">
            <svg viewBox="0 0 1200 100" preserveAspectRatio="none">
              <path className="jp-ecg-track" d="M0 52h285l24-1 16-8 15 18 27-48 30 73 32-40 20 6h120l21-1 18-9 16 17 26-44 28 64 29-34 19 7h115l21-1 18-8 16 16 27-45 28 65 29-35 19 8h125" />
            </svg>
          </div>
          <p className="jp-heartbeat-caption"><span className="jp-heartbeat-dot" /> One shared pulse. Many ways to help.</p>
        </div>
      </section>

      <section className="jp-orbit-section jp-section" aria-labelledby="jp-orbit-title">
        <div className="jp-container jp-orbit-layout">
          <div className="jp-orbit-copy">
            <p className="jp-eyebrow">A SHARED LANGUAGE</p>
            <h2 id="jp-orbit-title">Every group.<br /><span>Every possibility.</span></h2>
            <p>Choose a group to open the existing request list with that filter. The selection is a discovery aid—not a compatibility recommendation.</p>
            <div className="jp-selected-group" aria-live="polite">
              <span className="jp-selected-group-label">Selected group</span>
              <strong>{selectedGroup}</strong>
              <span>Inventory balances are not public.</span>
            </div>
            <Link className="jp-button jp-button-secondary" to={bloodRequestUrl}>
              View {selectedGroup} requests <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="jp-orbit-visual">
            <div className="jp-orbit-ring jp-orbit-ring-one" />
            <div className="jp-orbit-ring jp-orbit-ring-two" />
            <div className="jp-orbit-core">
              <span>GROUP</span>
              <strong>{selectedGroup}</strong>
              <small>SELECTED</small>
            </div>
            {bloodGroups.map((group, index) => {
              const angle = ((index * 45) - 90) * (Math.PI / 180);
              const position = {
                left: `${50 + (Math.cos(angle) * 38)}%`,
                top: `${50 + (Math.sin(angle) * 38)}%`,
              };

              return (
                <button
                  className={`jp-orbit-group${selectedGroup === group ? " is-selected" : ""}`}
                  style={position}
                  key={group}
                  type="button"
                  aria-pressed={selectedGroup === group}
                  aria-label={`${group}, select this blood group. Inventory availability is not public.`}
                  onClick={() => setSelectedGroup(group)}
                >
                  {group}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="jp-hospital-search-section jp-section" aria-labelledby="jp-hospital-search-title">
        <div className="jp-container">
          <div className="jp-section-heading jp-section-heading-centered">
            <p className="jp-eyebrow">VERIFIED FACILITIES</p>
            <h2 id="jp-hospital-search-title">Find a hospital.<br /><span>Start with a name or city.</span></h2>
          </div>
          <div className="jp-hospital-directory-search">
            <p>Search verified JeevaPulse hospitals and blood banks. Results use registered organization names and city-level locations only.</p>
            <HospitalAutocomplete
              id="homepage-hospital-search"
              label="Hospital or blood bank"
              onSelect={(hospital) => navigate(`/hospitals/${hospital.id}`)}
            />
          </div>
          <Link className="jp-hospital-directory-link" to="/hospitals">Browse the hospital directory <span aria-hidden="true">→</span></Link>
        </div>
      </section>

      <section className="jp-map-section jp-section" aria-labelledby="jp-map-title">
        <div className="jp-container jp-map-layout">
          <div className="jp-map-copy">
            <p className="jp-eyebrow">COMMUNITY, IN CONTEXT</p>
            <h2 id="jp-map-title">Closer through coordination.<br /><span>Careful with location.</span></h2>
            <p>This deployment does not expose a public map feed or precise donor coordinates. Request cities are shared only with signed-in participants; donor location sharing is never assumed.</p>
            <Link className="jp-card-link" to="/requests">Open the request workspace <span aria-hidden="true">→</span></Link>
          </div>
          <div className="jp-map-panel" aria-label="Illustrative network pattern; no live locations are shown">
            <div className="jp-map-grid" aria-hidden="true" />
            <svg className="jp-map-paths" viewBox="0 0 700 390" preserveAspectRatio="none" aria-hidden="true">
              <path d="M-20 305c95-58 105-8 186-83s98-103 179-53 103 81 173 17 115-89 205-98" />
              <path d="M-20 105c91 38 122 39 186 112s115 76 189 24 99-47 172 16 117 50 196 8" />
              <path d="M250-20c-5 80 13 102 73 143s68 91 29 155 2 79 74 132" />
              <path d="M540-20c-31 80-23 130 21 186s46 106 14 168 5 64 39 79" />
            </svg>
            <div className="jp-map-center" aria-hidden="true">
              <span className="jp-map-center-pulse" />
              <span className="jp-map-center-mark">+</span>
            </div>
            <div className="jp-map-label jp-map-label-top"><span /> PRIVACY FIRST</div>
            <div className="jp-map-label jp-map-label-bottom">ILLUSTRATIVE NETWORK · NO LIVE LOCATIONS</div>
          </div>
        </div>
      </section>

      <section className="jp-activity-section jp-section" aria-labelledby="jp-activity-title">
        <div className="jp-container jp-activity-layout">
          <div>
            <p className="jp-eyebrow">THE COMMUNITY IN MOTION</p>
            <h2 id="jp-activity-title">Real care.<br /><span>Shared responsibly.</span></h2>
            <p>Recent events are drawn from real records and shown without names, contact details, blood groups or locations.</p>
          </div>
          <div className="jp-activity-card" aria-live="polite">
            <div className="jp-card-topline"><span>RECENT ACTIVITY</span><span className="jp-activity-indicator" /></div>
            {platformSummary.loading ? (
              <p className="jp-activity-state" role="status">Loading recent activity…</p>
            ) : platformSummary.error ? (
              <p className="jp-activity-state" role="alert">Recent activity is currently unavailable.</p>
            ) : platformSummary.data?.activity?.length ? (
              <ul className="jp-activity-list">
                {platformSummary.data.activity.map((item, index) => (
                  <li key={`${item.type}-${item.occurredAt}-${index}`}>
                    <span className="jp-activity-dot" aria-hidden="true" />
                    <span>{item.label}</span>
                    <time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleDateString()}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <>
                <div className="jp-activity-empty-icon" aria-hidden="true">⌁</div>
                <h3>No recent platform activity</h3>
                <p>New verified activity will appear here without identifying the people involved.</p>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="jp-steps-section jp-section" id="about" aria-labelledby="jp-steps-title">
        <div className="jp-container">
          <div className="jp-section-heading jp-section-heading-centered">
            <p className="jp-eyebrow">HOW JEEVAPULSE WORKS</p>
            <h2 id="jp-steps-title">Four steps.<br /><span>One connected effort.</span></h2>
          </div>
          <ol className="jp-steps-grid">
            <li className="jp-step-card">
              <span className="jp-step-number">01</span>
              <span className="jp-step-icon" aria-hidden="true">↗</span>
              <h3>Register</h3>
              <p>Donors and requesters create accounts. Organization features open after administrator verification.</p>
            </li>
            <li className="jp-step-card">
              <span className="jp-step-number">02</span>
              <span className="jp-step-icon" aria-hidden="true">＋</span>
              <h3>Request</h3>
              <p>Authorized requesters share the blood group, component, quantity and city they need.</p>
            </li>
            <li className="jp-step-card">
              <span className="jp-step-number">03</span>
              <span className="jp-step-icon" aria-hidden="true">⌕</span>
              <h3>Coordinate</h3>
              <p>Participants use available group and city information to organize a response—not determine clinical suitability.</p>
            </li>
            <li className="jp-step-card">
              <span className="jp-step-number">04</span>
              <span className="jp-step-icon" aria-hidden="true">♥</span>
              <h3>Respond</h3>
              <p>Donors can respond, and requesters can follow progress in their secure workspace.</p>
            </li>
          </ol>
        </div>
      </section>

      <section className="jp-impact-section" aria-labelledby="jp-impact-title">
        <div className="jp-container jp-impact-content">
          <div className="jp-impact-symbol" aria-hidden="true">
            <svg viewBox="0 0 180 180">
              <path d="M90 154S29 117 29 70c0-21 15-37 35-37 12 0 21 7 26 18 5-11 14-18 26-18 20 0 35 16 35 37 0 47-61 84-61 84Z" />
              <path d="M48 91h25l10-17 15 37 11-22h25" />
            </svg>
          </div>
          <div>
            <p className="jp-eyebrow">YOUR PART MATTERS</p>
            <h2 id="jp-impact-title">Your blood can be someone’s tomorrow.</h2>
            <p>Totals below come from verified, non-demo platform records. They describe platform activity, not medical outcomes or individual impact.</p>
            <Link className="jp-button jp-button-primary" to="/register">Become a life saver <span aria-hidden="true">↗</span></Link>
          </div>
          <div className="jp-impact-privacy">
            <div className="jp-impact-stat">
              <strong>{getMetricValue(platformSummary, "confirmedDonations")}</strong>
              <span>Verified donations</span>
            </div>
            <div className="jp-impact-stat">
              <strong>{getMetricValue(platformSummary, "fulfilledRequests")}</strong>
              <span>Fulfilled requests</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function getMetricValue(summary, key) {
  if (summary.loading) {
    return "Loading";
  }
  if (summary.error || typeof summary.data?.metrics?.[key] !== "number") {
    return "Unavailable";
  }
  return summary.data.metrics[key].toLocaleString();
}

function MetricValue({ label, value }) {
  return (
    <div className="jp-metric-value">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function ServiceStatusRow({ label, value, state }) {
  return (
    <div className="jp-status-row">
      <span className={`jp-status-indicator ${state}`} aria-hidden="true" />
      <span>{label}</span>
      <strong className={state === "loading" ? "jp-status-loading" : ""}>{value}</strong>
    </div>
  );
}

export default HomePage;
