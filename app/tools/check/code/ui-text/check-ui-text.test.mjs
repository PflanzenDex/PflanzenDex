import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import plugin, { isUserFacingProp } from "./eslint-ui-text.mjs";
import { checkUiText } from "./check-ui-text.mjs";

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
});
const rule = plugin.rules["no-literal-text"];
const literal = { messageId: "literal" };

describe("FR-QG-26 rule ui-text/no-literal-text", () => {
  it("FR-QG-26 reports JSX text, user-facing props and announcer messages", () => {
    tester.run("no-literal-text", rule, {
      valid: [
        { code: "const a = <p>{t('deck.empty')}</p>;" },
        { code: "const a = <p> · {n} – 3 % </p>;" },
        { code: 'const a = <div className="flex gap-2" role="list" aria-label={t("x")} />;' },
        { code: 'const a = <Button variant="primary" type="button" />;' },
        { code: 'const s = "Standort fehlt";' },
      ],
      invalid: [
        { code: "const a = <p>Standort fehlt</p>;", errors: [literal] },
        { code: 'const a = <p>{"Gegossen"}</p>;', errors: [literal] },
        { code: "const a = <p>{`${n} Pflanzen`}</p>;", errors: [literal] },
        { code: 'const a = <button aria-label="Schließen" />;', errors: [literal] },
        {
          code: 'const a = <input placeholder="Suchen" title="Suche" />;',
          errors: [literal, literal],
        },
        { code: 'const a = <Field label={ok ? "Ja" : "Nein"} />;', errors: [literal, literal] },
        {
          code: 'const a = <Page loadingText="Lädt" closeLabel="Zu" />;',
          errors: [literal, literal],
        },
        { code: 'announcer.announce("Gespeichert");', errors: [literal] },
      ],
    });
  });

  it("FR-QG-26 reports German texts and user-facing sentences in plain .ts modules", () => {
    const filename = "a.ts";
    tester.run("no-literal-text", rule, {
      valid: [
        { filename, code: 'const s = t("error.offline");' },
        { filename, code: 'const s = { className: "flex gap-2", kind: "not found" };' },
        { filename, code: 'throw new Error("context is missing");' },
        { filename: "a.tsx", code: 'const s = { message: "Name fehlt" };' },
      ],
      invalid: [
        { filename, code: 'const s = "Bitte melde dich neu an.";', errors: [literal] },
        { filename, code: "const s = `${n} Blätter`;", errors: [literal] },
        { filename, code: 'const s = { message: "Name fehlt" };', errors: [literal] },
        {
          filename,
          code: 'const s = { message: "Bitte gib einen Namen ein" };',
          errors: [literal],
        },
        { filename, code: 'z.string().min(1, "Name fehlt, bitte ergänzen");', errors: [literal] },
      ],
    });
  });

  it("FR-QG-26 the rule takes no option, so no file can get an allowance", () => {
    assert.deepEqual(rule.meta.schema, []);
    tester.run("no-literal-text", rule, {
      valid: [],
      invalid: [{ code: "const a = <><p>Eins</p><p>Zwei</p></>;", errors: [literal, literal] }],
    });
  });

  it("FR-QG-26 props named …Label or …Text count, technical props do not", () => {
    assert.ok(isUserFacingProp("emptyLabel") && isUserFacingProp("loadingText"));
    assert.ok(
      !isUserFacingProp("className") && !isUserFacingProp("variant") && !isUserFacingProp("Label"),
    );
  });
});

describe("FR-QG-26 checkUiText is strict (QG-C8)", () => {
  it("FR-QG-26 passes when no file has a literal UI text", () => {
    assert.deepEqual(checkUiText(new Map()), []);
    assert.deepEqual(checkUiText(new Map([["a.tsx", 0]])), []);
  });
  it("FR-QG-26 UT-1: names every file with a literal and its count", () => {
    const errors = checkUiText(
      new Map([
        ["a.tsx", 2],
        ["b.tsx", 1],
      ]),
    );
    assert.equal(errors.length, 2);
    assert.match(errors[0], /^UT-1 a\.tsx: 2 .* none are allowed/);
    assert.match(errors[1], /^UT-1 b\.tsx: 1 .* none are allowed/);
  });
});
