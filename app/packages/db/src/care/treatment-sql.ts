// SQL shared by the treatment adapters (`treatments.ts`, `treatment-edit.ts`).

// Dates come back as text (the driver would build a `Date` in the server's time zone, NFR-08).
export const COLUMNS = `id, specimen_id as "specimenId", reason, agent, to_char(due_at, 'YYYY-MM-DD') as "dueAt", done,
  to_char(done_at, 'YYYY-MM-DD') as "doneAt", course_id as "courseId"`;
