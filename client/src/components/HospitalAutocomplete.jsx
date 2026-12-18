import { useEffect, useRef, useState } from "react";
import api from "../services/api.js";
import "./hospital-autocomplete.css";

function HospitalAutocomplete({
  id,
  label,
  value,
  onChange,
  onSelect,
  endpoint = "/hospitals",
  queryParam = "q",
  limitParam = "limit",
  placeholder = "Search hospital name or city",
  minimumQueryLength = 1,
  sourceNote = "Suggestions use registered organization names and city only. External listings are not configured.",
  required = false,
  name,
  debounceMs = 250,
}) {
  const [uncontrolledValue, setUncontrolledValue] = useState("");
  const [items, setItems] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [retry, setRetry] = useState(0);
  const rootRef = useRef(null);
  const selectedValue = useRef(null);
  const inputValue = value === undefined ? uncontrolledValue : value;
  const trimmedQuery = inputValue.trim();
  const canSearch = trimmedQuery.length >= minimumQueryLength;

  useEffect(() => {
    if (!canSearch) {
      setItems([]);
      setLoading(false);
      setError("");
      return undefined;
    }

    if (selectedValue.current === trimmedQuery) {
      selectedValue.current = null;
      setItems([]);
      setLoading(false);
      setError("");
      return undefined;
    }
    selectedValue.current = null;

    let active = true;
    const timerId = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const { data } = await api.get(endpoint, {
          params: {
            [queryParam]: trimmedQuery,
            ...(limitParam ? { [limitParam]: 8 } : {}),
          },
        });
        if (active) {
          setItems(Array.isArray(data.items) ? data.items : []);
          setActiveIndex(-1);
        }
      } catch {
        if (active) {
          setItems([]);
          setError("Could not search registered facilities. Check your connection and try again.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }, debounceMs);

    return () => {
      active = false;
      clearTimeout(timerId);
    };
  }, [canSearch, debounceMs, endpoint, limitParam, queryParam, retry, trimmedQuery]);

  useEffect(() => {
    function closeOnOutsidePointer(event) {
      if (!rootRef.current?.contains(event.target)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, []);

  function updateValue(nextValue) {
    if (value === undefined) {
      setUncontrolledValue(nextValue);
    }
    onChange?.(nextValue);
  }

  function selectItem(item) {
    selectedValue.current = item.name;
    updateValue(item.name);
    onSelect?.(item);
    setIsOpen(false);
    setActiveIndex(-1);
  }

  function handleKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => items.length
        ? (current + 1) % items.length
        : -1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => items.length
        ? (current <= 0 ? items.length - 1 : current - 1)
        : -1);
    } else if (event.key === "Enter" && isOpen && items.length > 0) {
      event.preventDefault();
      selectItem(items[activeIndex < 0 ? 0 : activeIndex]);
    } else if (event.key === "Escape") {
      setIsOpen(false);
      setActiveIndex(-1);
    }
  }

  const listId = `${id}-suggestions`;
  const showList = isOpen && Boolean(trimmedQuery);

  return (
    <div className="jp-hospital-autocomplete" ref={rootRef}>
      <label className="form-field" htmlFor={id}>
        <span>{label}{required && <span className="required-mark"> *</span>}</span>
        <span className="jp-hospital-input-wrap">
          <HospitalIcon />
          <input
            id={id}
            name={name}
            type="search"
            role="combobox"
            autoComplete="off"
            maxLength={80}
            value={inputValue}
            placeholder={placeholder}
            required={required}
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={listId}
            aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
            onFocus={() => setIsOpen(true)}
            onChange={(event) => {
              updateValue(event.target.value);
              setItems([]);
              setLoading(event.target.value.trim().length >= minimumQueryLength);
              setError("");
              setActiveIndex(-1);
              setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
          />
          <span className="jp-hospital-input-hint" aria-hidden="true">⌕</span>
        </span>
      </label>

      {showList && (
        <div className="jp-hospital-suggestions-wrap">
          <ul className="jp-hospital-suggestions" id={listId} role="listbox" aria-label="Hospital suggestions">
            {loading && (
              <li className="jp-hospital-suggestion-state" role="status">
                <span className="jp-hospital-spinner" aria-hidden="true" />
                Searching registered facilities…
              </li>
            )}
            {!loading && error && (
              <li className="jp-hospital-suggestion-state jp-hospital-suggestion-error" role="alert">
                <span>{error}</span>
                <button type="button" onClick={() => setRetry((current) => current + 1)}>Retry</button>
              </li>
            )}
            {!loading && !error && !canSearch && (
              <li className="jp-hospital-suggestion-state" role="status">
                Type at least {minimumQueryLength} characters to search.
              </li>
            )}
            {!loading && !error && canSearch && items.length === 0 && (
              <li className="jp-hospital-suggestion-state" role="status">
                No registered facilities match “{trimmedQuery}”.
              </li>
            )}
            {!loading && !error && items.map((item, index) => (
              <li key={item.id}>
                <button
                  className={`jp-hospital-suggestion${activeIndex === index ? " is-active" : ""}`}
                  id={`${listId}-${index}`}
                  type="button"
                  role="option"
                  aria-selected={activeIndex === index}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectItem(item)}
                >
                  <span className="jp-hospital-result-icon"><HospitalIcon /></span>
                  <span className="jp-hospital-result-copy">
                    <strong><HighlightMatch text={item.name} query={trimmedQuery} /></strong>
                    <span>
                      <HighlightMatch text={item.city || "Location not listed"} query={trimmedQuery} />
                      {item.address && item.address !== item.city && (
                        <> · <HighlightMatch text={item.address} query={trimmedQuery} /></>
                      )}
                      {item.state && <> · <HighlightMatch text={item.state} query={trimmedQuery} /></>}
                      {item.contactNumber && <> · {item.contactNumber}</>}
                      {item.bloodBankAvailable && <> · Blood bank</>}
                    </span>
                  </span>
                  <span className={`jp-hospital-source ${item.isDemo ? "is-demo" : ""}`}>
                    {item.isDemo ? "Demo record" : item.source === "external" ? "External" : "Verified"}
                  </span>
                  {item.distance !== undefined && item.distance !== null && (
                    <span className="jp-hospital-distance">
                      {typeof item.distance === "number" ? `${item.distance.toFixed(1)} km` : item.distance}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <p className="jp-hospital-source-note">{sourceNote}</p>
        </div>
      )}
    </div>
  );
}

function HighlightMatch({ text, query }) {
  const normalizedText = String(text || "");
  const start = normalizedText.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
  if (start < 0 || !query) {
    return normalizedText;
  }
  return (
    <>
      {normalizedText.slice(0, start)}
      <mark>{normalizedText.slice(start, start + query.length)}</mark>
      {normalizedText.slice(start + query.length)}
    </>
  );
}

function HospitalIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 20V6.5L12 3l8 3.5V20M2.5 20h19" />
      <path d="M12 8v7m-3.5-3.5h7M8 20v-3h8v3" />
    </svg>
  );
}

export default HospitalAutocomplete;
