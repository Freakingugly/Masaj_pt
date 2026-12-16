export function countAppointmentsOutsideWeeklySchedule(appointments, weeklyIntervals) {
  const intervalsByDay = new Map();
  for (const interval of weeklyIntervals) {
    const dayIntervals = intervalsByDay.get(Number(interval.day_of_week)) ?? [];
    dayIntervals.push(interval);
    intervalsByDay.set(Number(interval.day_of_week), dayIntervals);
  }

  return appointments.filter((appointment) => {
    const weekday = new Date(String(appointment.appointment_date) + "T12:00:00Z").getUTCDay();
    const start = String(appointment.start_time ?? "").slice(0, 5);
    const end = String(appointment.end_time ?? "").slice(0, 5);
    return !(intervalsByDay.get(weekday) ?? []).some((interval) =>
      String(interval.start_time).slice(0, 5) <= start &&
      String(interval.end_time).slice(0, 5) >= end
    );
  });
}
