
import React, { useEffect, useState } from "react";
import "./PWAInstallPrompt.css";

function PWAInstallPrompt() {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const handleBeforeInstall = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };

    const handleInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener(
      "beforeinstallprompt",
      handleBeforeInstall
    );

    window.addEventListener(
      "appinstalled",
      handleInstalled
    );

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstall
      );

      window.removeEventListener(
        "appinstalled",
        handleInstalled
      );
    };
  }, []);

  const installApp = async () => {
    if (!installPrompt) return;

    installPrompt.prompt();

    const result = await installPrompt.userChoice;

    if (result.outcome === "accepted") {
      setInstalled(true);
    }

    setInstallPrompt(null);
  };

  if (installed || !installPrompt) {
    return null;
  }

  return (
    <div className="pwa-install-banner">
      <div>
        <strong>Install UBC ROSCA</strong>
        <p>
          Add UBC ROSCA to your phone for easy access.
        </p>
      </div>

      <button onClick={installApp}>
        Install App
      </button>
    </div>
  );
}

export default PWAInstallPrompt;
