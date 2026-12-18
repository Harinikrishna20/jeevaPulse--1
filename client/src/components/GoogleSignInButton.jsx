import { useEffect, useRef, useState } from "react";
import { getErrorMessage } from "./FormControls.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import "./google-sign-in.css";

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
let scriptPromise;

function loadGoogleIdentity() {
  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google);
  }
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = () => resolve(window.google);
      script.onerror = () => reject(new Error("Google sign-in could not load. Check your connection and try again."));
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

function GoogleSignInButton({ onSuccess }) {
  const { googleLogin } = useAuth();
  const buttonRef = useRef(null);
  const successRef = useRef(onSuccess);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  successRef.current = onSuccess;

  useEffect(() => {
    if (!clientId) {
      return undefined;
    }

    let active = true;
    loadGoogleIdentity()
      .then((google) => {
        if (!active || !buttonRef.current) {
          return;
        }
        google.accounts.id.initialize({
          client_id: clientId,
          auto_select: false,
          callback: async ({ credential }) => {
            if (!credential) {
              setError("Google did not return a sign-in credential. Please try again.");
              return;
            }
            setLoading(true);
            setError("");
            try {
              const user = await googleLogin({ credential });
              successRef.current?.(user);
            } catch (requestError) {
              setError(getErrorMessage(requestError, "Google sign-in failed. Please try again."));
            } finally {
              setLoading(false);
            }
          },
        });
        google.accounts.id.renderButton(buttonRef.current, {
          theme: "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          width: Math.min(buttonRef.current.clientWidth || 320, 400),
        });
      })
      .catch((loadError) => {
        if (active) {
          setError(loadError.message);
        }
      });

    return () => {
      active = false;
      if (buttonRef.current) {
        buttonRef.current.replaceChildren();
      }
    };
  }, [googleLogin]);

  return (
    <div className="google-sign-in">
      {clientId ? (
        <div className={`google-sign-in-widget${loading ? " is-loading" : ""}`}>
          <div className="google-sign-in-button" ref={buttonRef} />
          {loading && <span className="google-sign-in-loading" role="status">Signing in with Google…</span>}
        </div>
      ) : (
        <div className="google-sign-in-unconfigured" role="status">
          <span className="google-sign-in-placeholder-mark" aria-hidden="true">G</span>
          <span className="google-sign-in-placeholder-copy">
            <strong>Continue with Google</strong>
            <small>Google sign-in isn't configured for this app yet.</small>
          </span>
          <span className="google-sign-in-unavailable">Unavailable</span>
        </div>
      )}
      {error && <p className="form-message error" role="alert">{error}</p>}
    </div>
  );
}

export default GoogleSignInButton;
