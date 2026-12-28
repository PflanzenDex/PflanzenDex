/** Host and database of a database URL, for the summary of an operator command; never the user or the password. */
export function describeTarget(databaseUrl: string): { target: string; database: string } {
  const url = new URL(databaseUrl);
  const database = decodeURIComponent(url.pathname.slice(1));
  return { target: `${url.host}/${database}`, database };
}
