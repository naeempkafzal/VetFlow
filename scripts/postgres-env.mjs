export function libpqEnvironment(connectionUrl) {
  const url = new URL(connectionUrl);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) throw new Error("Expected a PostgreSQL connection URL.");
  const env = {
    PGHOST: url.hostname.replace(/^\[|\]$/g, ""),
    PGPORT: url.port || "5432",
    PGDATABASE: decodeURIComponent(url.pathname.replace(/^\//, "")),
  };
  if (url.username) env.PGUSER = decodeURIComponent(url.username);
  if (url.password) env.PGPASSWORD = decodeURIComponent(url.password);

  const queryMap = {
    sslmode: "PGSSLMODE",
    sslrootcert: "PGSSLROOTCERT",
    sslcert: "PGSSLCERT",
    sslkey: "PGSSLKEY",
    sslpassword: "PGSSLPASSWORD",
    connect_timeout: "PGCONNECT_TIMEOUT",
    application_name: "PGAPPNAME",
    fallback_application_name: "PGAPPNAME",
    options: "PGOPTIONS",
    target_session_attrs: "PGTARGETSESSIONATTRS",
  };
  for (const [parameter, variable] of Object.entries(queryMap)) {
    const value = url.searchParams.get(parameter);
    if (value && !env[variable]) env[variable] = value;
  }
  return env;
}
