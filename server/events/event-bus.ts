import { logger } from "@/server/infra/logging/logger";

export type EventName =
  | "analysis.completed"
  | "decision.made"
  | "contract.signed"
  | "payment.received"
  | "feedback.submitted"
  | "proposal.generated"
  | "kit.generated"
  | "document.expiring"
  | "pipeline.stage.changed";

export type EventPayload<T = unknown> = {
  type: EventName;
  payload: T;
  tenantId: string;
  occurredAt: Date;
  causationId?: string;
};

type Handler<T = unknown> = (event: EventPayload<T>) => Promise<void> | void;

const handlers = new Map<EventName, Set<Handler>>();

export function on<T = unknown>(eventName: EventName, handler: Handler<T>) {
  if (!handlers.has(eventName)) {
    handlers.set(eventName, new Set());
  }
  handlers.get(eventName)!.add(handler as Handler);
}

export function off<T = unknown>(eventName: EventName, handler: Handler<T>) {
  handlers.get(eventName)?.delete(handler as Handler);
}

export async function emit<T = unknown>(event: EventPayload<T>): Promise<void> {
  const eventHandlers = handlers.get(event.type);
  if (!eventHandlers || eventHandlers.size === 0) return;

  const promises: Promise<void>[] = [];

  for (const handler of eventHandlers) {
    try {
      const result = handler(event);
      if (result instanceof Promise) {
        promises.push(result);
      }
    } catch (error) {
      logger.error("Event handler failed", {
        scope: "event-bus",
        eventType: event.type,
        tenantId: event.tenantId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (promises.length > 0) {
    await Promise.allSettled(promises);
  }
}

export function createEvent<T>(
  type: EventName,
  payload: T,
  tenantId: string,
  causationId?: string
): EventPayload<T> {
  return {
    type,
    payload,
    tenantId,
    occurredAt: new Date(),
    causationId,
  };
}
