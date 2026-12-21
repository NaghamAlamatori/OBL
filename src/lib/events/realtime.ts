import { EventEmitter } from "node:events";

export type SalonEntityChange =
  | "appointments"
  | "off_days"
  | "staff"
  | "staff_schedules"
  | "clients"
  | "services"
  | "settings"
  | "users";

export interface SalonChangeEvent {
  entity: SalonEntityChange;
  timestamp: string;
}

const globalForEvents = globalThis as unknown as {
  __oliverEmitter?: EventEmitter;
};

function getEmitter(): EventEmitter {
  if (!globalForEvents.__oliverEmitter) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(100);
    globalForEvents.__oliverEmitter = emitter;
  }
  return globalForEvents.__oliverEmitter;
}

export function notifySalonChange(entity: SalonEntityChange): void {
  const payload: SalonChangeEvent = {
    entity,
    timestamp: new Date().toISOString(),
  };
  getEmitter().emit("change", payload);
}

export function subscribeSalonChanges(
  listener: (event: SalonChangeEvent) => void
): () => void {
  const emitter = getEmitter();
  emitter.on("change", listener);
  return () => {
    emitter.off("change", listener);
  };
}
