import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api.js";
import { FormMessage, getErrorMessage } from "../components/FormControls.jsx";

function notificationPath(notification) {
  if (notification.resourceType === "blood_request") {
    return `/requests/${notification.resourceId}`;
  }
  if (notification.resourceType === "inventory_transfer") {
    return "/transfers";
  }
  if (notification.resourceType === "inventory") {
    return "/inventory";
  }
  if (notification.resourceType === "donation_record") {
    return "/donations";
  }
  if (notification.resourceType === "organization") {
    return "/dashboard";
  }
  return "/notifications";
}

function signalNotificationsUpdated() {
  window.dispatchEvent(new Event("jeevapulse:notifications-updated"));
}

function NotificationsPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (filter === "unread") {
      params.set("unreadOnly", "true");
    }

    try {
      const { data } = await api.get(`/notifications?${params.toString()}`);
      setItems(data.items);
      setUnreadCount(data.unreadCount);
      setPagination(data.pagination);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not load notifications."));
    } finally {
      setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  async function markRead(notificationId) {
    setError("");
    setWorking(notificationId);
    try {
      const { data } = await api.patch(`/notifications/${notificationId}/read`, {});
      setItems((current) => filter === "unread"
        ? current.filter((item) => item.id !== notificationId)
        : current.map((item) => item.id === notificationId ? data.notification : item));
      setUnreadCount((current) => Math.max(0, current - 1));
      if (filter === "unread") {
        const remainingItems = Math.max(0, pagination.totalItems - 1);
        const totalPages = Math.max(1, Math.ceil(remainingItems / 20));
        setPagination((current) => ({ ...current, totalItems: remainingItems, totalPages }));
        setPage((current) => Math.min(current, totalPages));
      }
      setNotice("Notification marked as read.");
      signalNotificationsUpdated();
      return true;
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not mark this notification as read."));
      return false;
    } finally {
      setWorking("");
    }
  }

  async function markAllRead() {
    setError("");
    setNotice("");
    setWorking("all");
    try {
      await api.patch("/notifications/read-all", {});
      setItems((current) => filter === "unread"
        ? []
        : current.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() })));
      setUnreadCount(0);
      if (filter === "unread") {
        setPage(1);
        setPagination({ page: 1, totalPages: 1, totalItems: 0 });
      }
      setNotice("All notifications marked as read.");
      signalNotificationsUpdated();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Could not mark notifications as read."));
    } finally {
      setWorking("");
    }
  }

  async function openNotification(event, notification) {
    event.preventDefault();
    if (!notification.readAt) {
      const marked = await markRead(notification.id);
      if (!marked) {
        return;
      }
    }
    navigate(notificationPath(notification));
  }

  function changeFilter(nextFilter) {
    setFilter(nextFilter);
    setPage(1);
    setNotice("");
  }

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <span className="section-kicker">IN-APP UPDATES</span>
          <h1>Notifications</h1>
          <p>{unreadCount} unread notification{unreadCount === 1 ? "" : "s"}. Updates refresh when you open this page and the header count refreshes periodically.</p>
        </div>
        {unreadCount > 0 && (
          <button className="button button-secondary" type="button" disabled={working === "all"} onClick={markAllRead}>
            {working === "all" ? "Marking…" : "Mark all as read"}
          </button>
        )}
      </div>

      <FormMessage>{error}</FormMessage>
      <FormMessage success>{notice}</FormMessage>

      <div className="filter-panel notification-filters" role="group" aria-label="Notification filter">
        <button className={`button ${filter === "all" ? "button-primary" : "button-secondary"}`} type="button" aria-pressed={filter === "all"} onClick={() => changeFilter("all")}>All</button>
        <button className={`button ${filter === "unread" ? "button-primary" : "button-secondary"}`} type="button" aria-pressed={filter === "unread"} onClick={() => changeFilter("unread")}>Unread</button>
      </div>

      {loading ? (
        <div className="empty-panel">Loading notifications…</div>
      ) : items.length === 0 ? (
        <div className="empty-panel"><strong>No {filter === "unread" ? "unread " : ""}notifications</strong><span>Request and transfer updates will appear here when relevant.</span></div>
      ) : (
        <div className="notification-list">
          {items.map((notification) => (
            <article className={`notification-card ${notification.readAt ? "read" : "unread"}`} key={notification.id}>
              <div>
                <span className="section-kicker">{notification.type.replaceAll("_", " ")}</span>
                {notification.isDemo && <span className="demo-record-badge">DEMO</span>}
                <h2>{notification.title}</h2>
                <p>{notification.message}</p>
                {notification.actorName && <p className="notification-actor">From {notification.actorName}</p>}
                <time>{new Date(notification.createdAt).toLocaleString()}</time>
              </div>
              <div className="notification-actions">
                <a href={notificationPath(notification)} onClick={(event) => openNotification(event, notification)}>Open</a>
                {!notification.readAt && (
                  <button type="button" disabled={working === notification.id || working === "all"} onClick={() => markRead(notification.id)}>
                    {working === notification.id ? "Saving…" : "Mark read"}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {!loading && pagination.totalPages > 1 && (
        <div className="pagination">
          <button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
          <span>Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} notifications</span>
          <button className="button button-secondary" type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>
      )}
    </main>
  );
}

export default NotificationsPage;
