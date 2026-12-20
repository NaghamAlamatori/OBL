import { getDb } from "@/lib/db";

export interface ReportFilter {
  fromDate: string;
  toDate: string;
  staffId?: string;
}

export interface ReportsSummary {
  totalAppointments: number;
  completedAppointments: number;
  scheduledAppointments: number;
  cancelledAppointments: number;
  noShowAppointments: number;
  totalRevenue: number;
  totalDiscounts: number;
  newClientsCount: number;
  topServices: Array<{
    service_name: string;
    bookings_count: number;
    revenue: number;
  }>;
  staffBreakdown: Array<{
    staff_id: string;
    staff_name: string;
    calendar_color: string;
    total_appointments: number;
    completed_appointments: number;
    cancelled_appointments: number;
    no_show_appointments: number;
    revenue: number;
  }>;
}

export async function getReportsSummary(
  filter: ReportFilter
): Promise<ReportsSummary> {
  const db = await getDb();
  const conditions = ["a.appointment_date BETWEEN ? AND ?"];
  const params: string[] = [filter.fromDate, filter.toDate];

  if (filter.staffId) {
    conditions.push("a.staff_id = ?");
    params.push(filter.staffId);
  }

  const whereClause = conditions.join(" AND ");

  const totalsRow = await db.get<Record<string, number>>(
    `SELECT
      COUNT(*) AS total_appointments,
      SUM(CASE WHEN a.status = 'completed' THEN 1 ELSE 0 END) AS completed_appointments,
      SUM(CASE WHEN a.status = 'scheduled' THEN 1 ELSE 0 END) AS scheduled_appointments,
      SUM(CASE WHEN a.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_appointments,
      SUM(CASE WHEN a.status = 'no_show' THEN 1 ELSE 0 END) AS no_show_appointments,
      COALESCE(SUM(CASE WHEN a.status = 'completed' THEN a.final_price ELSE 0 END), 0) AS total_revenue,
      COALESCE(SUM(CASE WHEN a.status = 'completed' THEN a.discount ELSE 0 END), 0) AS total_discounts
    FROM appointments a
    WHERE ${whereClause}`,
    params
  );

  const newClientsRow = await db.get<{ count: number }>(
    `SELECT COUNT(*) AS count
     FROM clients
     WHERE SUBSTR(created_at, 1, 10) BETWEEN ? AND ?
       AND is_archived = 0`,
    [filter.fromDate, filter.toDate]
  );

  const topServicesRaw = await db.all<{
    service_name: string;
    bookings_count: number;
    revenue: number;
  }>(
    `SELECT
      aps.service_name_snapshot AS service_name,
      COUNT(*) AS bookings_count,
      COALESCE(SUM(CASE WHEN a.status = 'completed' THEN aps.price_snapshot ELSE 0 END), 0) AS revenue
    FROM appointment_services aps
    JOIN appointments a ON a.id = aps.appointment_id
    WHERE ${whereClause} AND a.status <> 'cancelled'
    GROUP BY aps.service_name_snapshot
    ORDER BY bookings_count DESC, revenue DESC
    LIMIT 10`,
    params
  );

  const topServices = topServicesRaw.map((r) => ({
    service_name: r.service_name,
    bookings_count: Number(r.bookings_count),
    revenue: Number(r.revenue),
  }));

  const staffCondition = filter.staffId ? "WHERE s.id = ?" : "";
  const staffParams = filter.staffId
    ? [filter.fromDate, filter.toDate, filter.staffId]
    : [filter.fromDate, filter.toDate];

  const staffBreakdownRaw = await db.all<{
    staff_id: string;
    staff_name: string;
    calendar_color: string;
    total_appointments: number;
    completed_appointments: number;
    cancelled_appointments: number;
    no_show_appointments: number;
    revenue: number;
  }>(
    `SELECT
      s.id AS staff_id,
      s.full_name AS staff_name,
      s.calendar_color,
      COUNT(a.id) AS total_appointments,
      SUM(CASE WHEN a.status = 'completed' THEN 1 ELSE 0 END) AS completed_appointments,
      SUM(CASE WHEN a.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_appointments,
      SUM(CASE WHEN a.status = 'no_show' THEN 1 ELSE 0 END) AS no_show_appointments,
      COALESCE(SUM(CASE WHEN a.status = 'completed' THEN a.final_price ELSE 0 END), 0) AS revenue
    FROM staff s
    LEFT JOIN appointments a
      ON a.staff_id = s.id
      AND a.appointment_date BETWEEN ? AND ?
    ${staffCondition}
    GROUP BY s.id
    ORDER BY revenue DESC, total_appointments DESC, s.full_name ASC`,
    staffParams
  );

  const staffBreakdown = staffBreakdownRaw.map((r) => ({
    staff_id: r.staff_id,
    staff_name: r.staff_name,
    calendar_color: r.calendar_color,
    total_appointments: Number(r.total_appointments ?? 0),
    completed_appointments: Number(r.completed_appointments ?? 0),
    cancelled_appointments: Number(r.cancelled_appointments ?? 0),
    no_show_appointments: Number(r.no_show_appointments ?? 0),
    revenue: Number(r.revenue ?? 0),
  }));

  return {
    totalAppointments: Number(totalsRow?.total_appointments ?? 0),
    completedAppointments: Number(totalsRow?.completed_appointments ?? 0),
    scheduledAppointments: Number(totalsRow?.scheduled_appointments ?? 0),
    cancelledAppointments: Number(totalsRow?.cancelled_appointments ?? 0),
    noShowAppointments: Number(totalsRow?.no_show_appointments ?? 0),
    totalRevenue: Number(totalsRow?.total_revenue ?? 0),
    totalDiscounts: Number(totalsRow?.total_discounts ?? 0),
    newClientsCount: Number(newClientsRow?.count ?? 0),
    topServices,
    staffBreakdown,
  };
}
