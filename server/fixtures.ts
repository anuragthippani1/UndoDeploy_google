export interface SnapshotRow {
  event_id: string;
  ticket_id: string;
  customer: string;
  total_cents: number;
}

export interface PostSnapshotEvent {
  id: string;
  type: string;
  deliveredAt: string;
  payload: Record<string, unknown>;
}

export interface ScenarioDefinition {
  id: string;
  label: string;
  description: string;
  events: PostSnapshotEvent[];
}

export const INITIAL_SNAPSHOT: ReadonlyArray<Readonly<SnapshotRow>> = Object.freeze([
  Object.freeze({
    event_id: "evt-100",
    ticket_id: "T-100",
    customer: "Original demo customer",
    total_cents: 59900,
  }),
]);

export const STANDARD_EVENTS: PostSnapshotEvent[] = [
  {
    id: "evt-101",
    type: "booking.single",
    deliveredAt: "2026-12-27T14:02:11Z",
    payload: {
      ticket_id: "T-101",
      customer: "Demo customer A",
      total_cents: 129900,
    },
  },
  {
    id: "evt-102",
    type: "booking.single",
    deliveredAt: "2026-12-27T14:04:39Z",
    payload: {
      ticket_id: "T-102",
      customer: "Demo customer B",
      total_cents: 89900,
    },
  },
  {
    id: "evt-103",
    type: "booking.group",
    deliveredAt: "2026-12-27T14:06:04Z",
    payload: {
      tickets: ["T-103", "T-104", "T-105"],
      customer: "Demo customer C",
      total_cents: 249900,
    },
  },
];

export const SCENARIOS: Record<string, ScenarioDefinition> = {
  standard: {
    id: "standard",
    label: "Standard v2 rollback",
    description: "2 compatible solo bookings and 1 unsupported group booking after snapshot evt-100.",
    events: STANDARD_EVENTS,
  },
  duplicate: {
    id: "duplicate",
    label: "Duplicate delivery",
    description: "evt-101 is delivered twice with an identical payload; replay skips the duplicate.",
    events: [
      ...STANDARD_EVENTS,
      {
        id: "evt-101",
        type: "booking.single",
        deliveredAt: "2026-12-27T14:07:18Z",
        payload: {
          ticket_id: "T-101",
          customer: "Demo customer A",
          total_cents: 129900,
        },
      },
    ],
  },
  invalid: {
    id: "invalid",
    label: "Invalid amount & type",
    description: "Includes a solo booking with a negative total_cents amount that must be held.",
    events: [
      ...STANDARD_EVENTS,
      {
        id: "evt-104",
        type: "booking.single",
        deliveredAt: "2026-12-27T14:08:42Z",
        payload: {
          ticket_id: "T-106",
          customer: "Demo customer D",
          total_cents: -5000,
        },
      },
    ],
  },
  conflict: {
    id: "conflict",
    label: "ID & ticket collisions",
    description: "Reuses evt-101 with a different payload and assigns T-102 to a new event ID.",
    events: [
      ...STANDARD_EVENTS,
      {
        id: "evt-101",
        type: "booking.single",
        deliveredAt: "2026-12-27T14:09:15Z",
        payload: {
          ticket_id: "T-101",
          customer: "Demo customer A",
          total_cents: 199900,
        },
      },
      {
        id: "evt-105",
        type: "booking.single",
        deliveredAt: "2026-12-27T14:10:02Z",
        payload: {
          ticket_id: "T-102",
          customer: "Demo customer E",
          total_cents: 74900,
        },
      },
    ],
  },
};

export interface TimelineStage {
  id: string;
  step: string;
  title: string;
  timestamp: string;
  summary: string;
  detail: string;
}

export const TIMELINE_STAGES: TimelineStage[] = [
  {
    id: "snapshot",
    step: "01",
    title: "v1 Snapshot",
    timestamp: "14:00 UTC",
    summary: "bookings table frozen at evt-100",
    detail: "Single-ticket v1 schema stores 1 baseline row (evt-100, T-100, ₹599.00). Ordinary rollback stops here and loses 100% of post-snapshot orders.",
  },
  {
    id: "release",
    step: "02",
    title: "v2 Release",
    timestamp: "14:01 UTC",
    summary: "Group bookings enabled in v2",
    detail: "Post-snapshot traffic writes solo bookings (evt-101, evt-102) and a multi-ticket group booking (evt-103) using a tickets[] array incompatible with v1.",
  },
  {
    id: "incident",
    step: "03",
    title: "Release Failure",
    timestamp: "14:07 UTC",
    summary: "Rollback triggered; data divergence",
    detail: "Reverting the application binary to v1 breaks group booking reads while restoring the 14:00 snapshot directly would wipe out recent customer orders.",
  },
  {
    id: "rehearsal",
    step: "04",
    title: "Isolated Rehearsal",
    timestamp: "Sandbox",
    summary: "Safe replay + human review hold",
    detail: "UndoDeploy clones the snapshot into a disposable in-memory SQLite database, validates every event deterministically, restores compatible rows, and holds conflicts.",
  },
];
