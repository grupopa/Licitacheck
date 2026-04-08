const BRIDGE_CAPTURE_REQUEST = "LICITACHECK_COMPRASGOV_CAPTURE_REQUEST";
const BRIDGE_CAPTURE_RESPONSE = "LICITACHECK_COMPRASGOV_CAPTURE_RESPONSE";
const BRIDGE_PING_REQUEST = "LICITACHECK_COMPRASGOV_PING_REQUEST";
const BRIDGE_PING_RESPONSE = "LICITACHECK_COMPRASGOV_PING_RESPONSE";
const BRIDGE_CLEAR_CAPTURE_REQUEST = "LICITACHECK_COMPRASGOV_CLEAR_CAPTURE_REQUEST";
const BRIDGE_CLEAR_CAPTURE_RESPONSE = "LICITACHECK_COMPRASGOV_CLEAR_CAPTURE_RESPONSE";

function postToPage(payload) {
  window.postMessage(payload, "*");
}

window.addEventListener("message", (event) => {
  if (event.source !== window) {
    return;
  }

  const data = event.data;
  if (!data || typeof data !== "object") {
    return;
  }

  if (data.type === BRIDGE_PING_REQUEST && typeof data.requestId === "string") {
    chrome.runtime.sendMessage(
      {
        type: "LICITACHECK_COMPRASGOV_HEALTH"
      },
      (response) => {
        if (chrome.runtime.lastError) {
          postToPage({
            type: BRIDGE_PING_RESPONSE,
            requestId: data.requestId,
            ok: false
          });
          return;
        }

        postToPage({
          type: BRIDGE_PING_RESPONSE,
          requestId: data.requestId,
          ok: Boolean(response && response.ok)
        });
      }
    );
    return;
  }

  if (data.type === BRIDGE_CLEAR_CAPTURE_REQUEST && typeof data.requestId === "string") {
    chrome.runtime.sendMessage(
      {
        type: "LICITACHECK_COMPRASGOV_CLEAR_CAPTURE"
      },
      (response) => {
        if (chrome.runtime.lastError) {
          postToPage({
            type: BRIDGE_CLEAR_CAPTURE_RESPONSE,
            requestId: data.requestId,
            ok: false
          });
          return;
        }

        postToPage({
          type: BRIDGE_CLEAR_CAPTURE_RESPONSE,
          requestId: data.requestId,
          ok: Boolean(response && response.ok)
        });
      }
    );
    return;
  }

  if (data.type !== BRIDGE_CAPTURE_REQUEST || typeof data.requestId !== "string") {
    return;
  }

  chrome.runtime.sendMessage(
    {
      type: "LICITACHECK_COMPRASGOV_GET_CAPTURE"
    },
    (response) => {
      if (chrome.runtime.lastError) {
        postToPage({
          type: BRIDGE_CAPTURE_RESPONSE,
          requestId: data.requestId,
          ok: false,
          error: "Falha ao acessar extensão local."
        });
        return;
      }

      postToPage({
        type: BRIDGE_CAPTURE_RESPONSE,
        requestId: data.requestId,
        ok: Boolean(response && response.ok),
        error: response && response.error ? String(response.error) : undefined,
        capture: response && response.capture ? response.capture : undefined
      });
    }
  );
});
