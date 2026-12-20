import * as React from "react";

export function broadcastSalonChange(entity: string) {
  if (typeof window === "undefined") return;
  try {
    const channel = new BroadcastChannel("oliver-salon-updates");
    channel.postMessage({ entity, timestamp: Date.now() });
    channel.close();
  } catch {
    // BroadcastChannel unavailable in older environments
  }
}

export function useSalonRealtime(onUpdate: () => void) {
  const onUpdateRef = React.useRef(onUpdate);

  React.useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  React.useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/events");
      es.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as { entity?: string };
          if (parsed.entity && parsed.entity !== "connected") {
            onUpdateRef.current();
          }
        } catch {
          // Ignore malformed keepalive
        }
      };
    } catch {
      // Ignore SSE connection errors
    }

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel("oliver-salon-updates");
      channel.onmessage = () => {
        onUpdateRef.current();
      };
    } catch {
      // Ignore
    }

    return () => {
      es?.close();
      channel?.close();
    };
  }, []);
}
