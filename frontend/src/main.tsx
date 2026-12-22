import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";

import App from "@/App";
import { useAuthStore } from "@/stores/authStore";

import "./index.css";

window.addEventListener("nookspace:unauthorized", () => {
  useAuthStore.getState().clearSession();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SWRConfig
      value={{
        shouldRetryOnError: false,
        revalidateOnFocus: true,
        focusThrottleInterval: 15000,
      }}
    >
      <App />
    </SWRConfig>
  </StrictMode>,
);
