const PUSH_REFRESH_MESSAGE_TYPE = "GEMINI_RESET_PUSH";
const PREVIEW_NOTIFICATION_TAG = "gemini-reset-preview";

function isSameOriginHomeClient(client) {
  try {
    const home = new URL("/", self.location.origin);
    const url = new URL(client.url);
    return url.origin === home.origin && url.pathname === home.pathname;
  } catch {
    return false;
  }
}

function postRefreshMessage(client, source) {
  if (client && typeof client.postMessage === "function") {
    try {
      client.postMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source });
    } catch {
      // Ignore closed or unreachable client tabs.
    }
  }
}

async function notifyHomeClients(source) {
  try {
    const windowClients = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    for (const client of windowClients) {
      if (isSameOriginHomeClient(client)) {
        postRefreshMessage(client, source);
      }
    }
  } catch {
    // Notification delivery must never fail if tab messaging is unavailable.
  }
}

self.addEventListener("push", (event) => {
  let title = "Gemini Resets";
  let body = "Open Gemini Resets to see the latest updates.";
  let tag = "gemini-update";

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.title === "string" && parsed.title.trim()) title = parsed.title;
        if (typeof parsed.body === "string" && parsed.body.trim()) body = parsed.body;
        if (typeof parsed.tag === "string" && parsed.tag.trim()) tag = parsed.tag;
      }
    } catch {
      // Still show a neutral notification if a push has no usable payload.
    }
  }

  const tasks = [
    self.registration.showNotification(title, {
      body,
      icon: "/pwa/icon-192.png",
      badge: "/icon.png",
      tag,
    }),
  ];

  if (tag !== PREVIEW_NOTIFICATION_TAG) {
    tasks.push(notifyHomeClients("push"));
  }

  event.waitUntil(Promise.all(tasks));
});

self.addEventListener("notificationclick", (event) => {
  const shouldRefresh = event.notification?.tag !== PREVIEW_NOTIFICATION_TAG;
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (windowClients) => {
        const home = new URL("/", self.location.origin);
        const homeClient = windowClients.find((client) => isSameOriginHomeClient(client));
        if (homeClient) {
          await homeClient.focus();
          if (shouldRefresh) {
            postRefreshMessage(homeClient, "click");
          }
          return homeClient;
        }
        return self.clients.openWindow(home.href);
      }),
  );
});
