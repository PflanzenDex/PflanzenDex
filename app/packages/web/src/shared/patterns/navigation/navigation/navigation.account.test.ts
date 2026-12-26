import { describe, expect, it } from "vitest";
import { pageTitle } from "../nav-item";
import {
  ACCOUNT_TOPICS,
  accountPageOf,
  accountTopicAddress,
  legacyTopicAddress,
  type AccountTopicSection,
} from "./account-address";
import { viewTitle } from "./navigation";

describe("US-QS-17 the topics of Konto that are only read or switch at once are pages (SG-NAV-04)", () => {
  it("US-QS-17 · SG-NAV-05 an address `/account/<section>/<topic>` names its section and topic", () => {
    expect(accountPageOf("/account/ai-clients/howto")).toEqual({
      section: "aiClients",
      topic: "howto",
    });
    expect(accountPageOf("/account/settings/privacy/")).toEqual({
      section: "settings",
      topic: "privacy",
    });
    expect(accountPageOf("/account/functions/today")).toEqual({
      section: "functions",
      topic: "today",
    });
    expect(accountTopicAddress("reminders", "inbox")).toBe("/account/reminders/inbox");
  });

  it("US-QS-17 a section, an unknown topic and a task with its own save are no topic pages", () => {
    const none = [
      "/account",
      "/account/settings",
      "/account/settings/wishlist",
      "/account/settings/light",
      "/account/ai-clients/new-task",
      "/account/achievements/pause",
      "/account/reminders/times",
      "/account/nope/x",
      "/account/settings/privacy/more",
      "/collection/costs",
    ];
    for (const path of none) expect([path, accountPageOf(path)]).toEqual([path, null]);
  });

  it("US-QS-09 · US-QS-17 each topic page has its own title in the tab", () => {
    const titles = (Object.keys(ACCOUNT_TOPICS) as (keyof typeof ACCOUNT_TOPICS)[]).flatMap(
      (section) =>
        ACCOUNT_TOPICS[section].map((topic) =>
          viewTitle(accountTopicAddress(section as AccountTopicSection, topic)),
        ),
    );
    expect(new Set(titles).size).toBe(titles.length);
    expect(titles).not.toContain(pageTitle("Konto"));
    expect(viewTitle("/account/settings/privacy")).toBe(pageTitle("Datenschutz und Empfehlungen"));
    expect(viewTitle("/account/ai-clients/howto")).toBe(
      pageTitle("So verbindest du einen KI-Client"),
    );
    expect(viewTitle("/account/achievements/year")).toBe(pageTitle("Jahresrückblick"));
  });

  it("US-QS-17 every old `?sheet=` address of a topic leads to its page, any other sheet stays", () => {
    expect(legacyTopicAddress("settings", "privacy")).toBe("/account/settings/privacy");
    expect(legacyTopicAddress("aiClients", "howto")).toBe("/account/ai-clients/howto");
    expect(legacyTopicAddress("achievements", "earned")).toBe("/account/achievements/earned");
    expect(legacyTopicAddress("functions", "fn-friends")).toBe("/account/functions/friends");
    expect(legacyTopicAddress("settings", "wishlist")).toBeNull();
    expect(legacyTopicAddress("settings", null)).toBeNull();
    expect(legacyTopicAddress("reminders", "times")).toBeNull();
    expect(legacyTopicAddress("functions", "fn-")).toBeNull();
    expect(legacyTopicAddress("profile", "profile")).toBeNull();
  });
});
