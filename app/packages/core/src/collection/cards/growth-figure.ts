// The growth figure of a specimen card (US-ACH-05, DS-54): the card carries it, so the plant page paints it with the rest.

/** The growth of a plant since its first reading (US-ACH-05): `since` is the local date of that reading, `growth` in cm. */
export interface GrowthFigure {
  readonly since: string;
  readonly growth: number;
}

/** The figure on a card: it stands with `lastMeasurement` from one answer; absent without a growth moment. */
export interface WithGrowthFigure {
  readonly growthFigure?: GrowthFigure;
}

/** Present and `true` for a plant of a variegated cultivar: only such a plant offers event logging (US-VAR-07). */
export interface VariegationMark {
  readonly variegated?: true;
}

/**
 * Port "Growth figure per specimen" (US-ACH-05): `achievements` implements it. A specimen with a growth moment is in the
 * answer; every other one, and every one in calm mode (US-ACH-08), is missing. Only specimens of the account `userId` are
 * asked for.
 */
export interface GrowthFigureSource {
  forSpecimens(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, GrowthFigure>>;
}
