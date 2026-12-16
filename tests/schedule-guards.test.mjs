import test from "node:test";
import assert from "node:assert/strict";
import { countAppointmentsOutsideWeeklySchedule } from "../supabase/functions/api/schedule-guards.mjs";

const appointment = (id, date, start, end) => ({
  id, appointment_date: date, start_time: start, end_time: end,
});
const interval = (day, start, end) => ({
  day_of_week: day, start_time: start, end_time: end,
});

test("keeps appointments fully covered by a new weekly interval", () => {
  const affected = countAppointmentsOutsideWeeklySchedule(
    [appointment("inside", "2026-12-21", "10:00:00", "11:00:00")],
    [interval(1, "09:00:00", "18:00:00")],
  );
  assert.deepEqual(affected, []);
});

test("marks appointments on a newly closed weekday as affected", () => {
  const affected = countAppointmentsOutsideWeeklySchedule(
    [appointment("closed-day", "2026-12-21", "10:00", "11:00")],
    [interval(2, "09:00", "18:00")],
  );
  assert.deepEqual(affected.map((row) => row.id), ["closed-day"]);
});

test("marks appointments outside shortened hours as affected", () => {
  const affected = countAppointmentsOutsideWeeklySchedule(
    [
      appointment("before", "2026-12-21", "08:30", "09:30"),
      appointment("inside", "2026-12-21", "10:00", "11:00"),
      appointment("after", "2026-12-21", "17:30", "18:30"),
    ],
    [interval(1, "09:00", "18:00")],
  );
  assert.deepEqual(affected.map((row) => row.id), ["before", "after"]);
});

test("supports split shifts and does not treat a lunch break as working time", () => {
  const affected = countAppointmentsOutsideWeeklySchedule(
    [
      appointment("morning", "2026-12-21", "10:00", "11:00"),
      appointment("lunch", "2026-12-21", "12:30", "13:30"),
      appointment("evening", "2026-12-21", "15:00", "16:00"),
    ],
    [interval(1, "09:00", "12:00"), interval(1, "14:00", "18:00")],
  );
  assert.deepEqual(affected.map((row) => row.id), ["lunch"]);
});

test("requires the full appointment duration to fit in a working interval", () => {
  const affected = countAppointmentsOutsideWeeklySchedule(
    [appointment("partial", "2026-12-21", "11:30", "12:30")],
    [interval(1, "09:00", "12:00")],
  );
  assert.deepEqual(affected.map((row) => row.id), ["partial"]);
});

test("handles Sunday and Monday using the database day-of-week convention", () => {
  const affected = countAppointmentsOutsideWeeklySchedule(
    [
      appointment("sunday", "2026-12-20", "10:00", "11:00"),
      appointment("monday", "2026-12-21", "10:00", "11:00"),
    ],
    [interval(0, "09:00", "18:00")],
  );
  assert.deepEqual(affected.map((row) => row.id), ["monday"]);
});

test("returns every affected appointment without mutating inputs", () => {
  const appointments = [
    appointment("a", "2026-12-21", "10:00", "11:00"),
    appointment("b", "2026-12-21", "19:00", "20:00"),
  ];
  const original = structuredClone(appointments);
  const affected = countAppointmentsOutsideWeeklySchedule(appointments, [interval(1, "09:00", "18:00")]);
  assert.deepEqual(affected.map((row) => row.id), ["b"]);
  assert.deepEqual(appointments, original);
});
