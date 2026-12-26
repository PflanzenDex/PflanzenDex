// US-DEV-06, FR-DEV-07 (issue 3294): the text of a GitHub release: the commit notes of semantic-release's own generator,
// then the data state (data-state-notes.mjs). GitHub refuses a release text above 125,000 characters, and at that point the
// tag exists already and can never be deleted. So the notes write commits and numbers as plain text, which GitHub links by
// itself, and a text that is still too long is cut at a line end and says so (P-10). semantic-release loads this module as
// its notes plugin (app/config/project/release.config.js); publish-missing-release.mjs uses the same function.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { readDataState, renderDataState } from "./data-state-notes.mjs";

/** GitHub's limit is 125,000 characters. */
export const MAX_NOTES = 120_000;

// The generator is a dependency of semantic-release, not of the app: resolve it from there, so both use one version.
const fromApp = createRequire(new URL("../../app/package.json", import.meta.url));
const fromSemanticRelease = createRequire(fromApp.resolve("semantic-release"));
const generatorPath = fromSemanticRelease.resolve("@semantic-release/release-notes-generator");
const generator = await import(pathToFileURL(generatorPath).href);

/** Joins the commit notes and the last section; above `max` the commit notes end at a line end and a line says so. */
export function fitNotes(commitNotes, tail, max = MAX_NOTES) {
  const notes = commitNotes.trim();
  const whole = `${notes}\n\n${tail}`;
  if (whole.length <= max) return whole;
  const hint =
    "**These notes are cut here: GitHub limits their length.** The link in the heading shows every change.";
  const room = max - tail.length - hint.length - 4;
  const kept = notes.slice(0, notes.lastIndexOf("\n", room)).trimEnd();
  return `${kept}\n\n${hint}\n\n${tail}`;
}

const currentDataState = () => renderDataState(readDataState());

/** semantic-release `generateNotes` step; it passes two arguments. `dataState` returns the last section. */
export async function generateNotes(pluginConfig, context, dataState = currentDataState) {
  const notes = await generator.generateNotes({ ...pluginConfig, linkReferences: false }, context);
  return fitNotes(notes, dataState());
}
