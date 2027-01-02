// `make source-drift`: the weekly check of the real sources (US-DEV-03, issue 1672), run by source-drift.yml. About ten
// requests, one after the other, through the app's own source client (throttle, retry, user agent). It prints the report
// and always ends with 0 when it could write one: the workflow decides what becomes of it.
import { appSourceClient } from "../app-client";
import { checkSources, renderReport } from "./drift";

process.stdout.write(renderReport(await checkSources(appSourceClient(process.env).sources)));
