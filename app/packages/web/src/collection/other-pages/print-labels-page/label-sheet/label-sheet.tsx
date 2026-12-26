import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { labelAddress, qrModules } from "../label-code";
import {
  PrintLabel,
  type PrintLabelFormat,
} from "@/shared/patterns/display/print-label/print-label";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { plantNameText } from "@/shared/species-name/species-name";
import { QrCode } from "../qr-code/qr-code";

/** The formats of `PrintLabel` (US-BES-17, starting values, assumption). */
export type LabelFormat = PrintLabelFormat;

/**
 * What a label prints: the plant's name, its cultivar when the species has one, and the plant's id for the address.
 * `scientific` is the species' scientific name, so a name that is that name stands in italics (SG-TYPE-06).
 */
export type LabelPlant = {
  id: string;
  name: string;
  scientific: string | null;
  cultivar: string | null;
};

/** One label: the QR code of the address on the left, the name and the cultivar on the right (US-BES-17). */
function PotLabel(props: { plant: LabelPlant; format: LabelFormat; origin: string }) {
  const { plant, format, origin } = props;
  const modules = useMemo(() => qrModules(labelAddress(origin, plant.id)), [origin, plant.id]);
  return (
    <PrintLabel
      format={format}
      code={(className) => <QrCode modules={modules} className={className} />}
      title={plantNameText(plant.name, plant.scientific)}
      subtitle={plant.cultivar ? `'${plant.cultivar}'` : null}
    />
  );
}

/**
 * One label as a preview on screen (US-BES-17): the very label that prints. It is no part of the print region and is
 * hidden in print, so it never prints a second time.
 */
export function SampleLabel(props: { plant: LabelPlant; format: LabelFormat; label: string }) {
  return (
    <div className="print:hidden">
      {/* The caption stands as the direct child of the figure (HTML-AAM). */}
      <TextPair as="figure">
        <figcaption className="text-sm text-muted-foreground">{props.label}</figcaption>
        <div className="w-fit max-w-full border border-border forced-colors:border-[CanvasText]">
          <PotLabel plant={props.plant} format={props.format} origin={window.location.origin} />
        </div>
      </TextPair>
    </div>
  );
}

/** The labels of the chosen plants in the chosen format; the sheet is a grid of three columns (US-BES-17). */
export function LabelSheet(props: {
  plants: readonly LabelPlant[];
  format: LabelFormat;
  origin: string;
}) {
  const { plants, format, origin } = props;
  return (
    <div className={format === "sheet" ? "grid w-[210mm] grid-cols-3" : "block"}>
      {plants.map((plant) => (
        <PotLabel key={plant.id} plant={plant} format={format} origin={origin} />
      ))}
    </div>
  );
}

/**
 * The labels in the print-only region at the end of the body (US-BES-17): hidden on screen, shown in print. The section
 * is marked `data-print-labels`; while it is on the page, tokens.css hides the rest of the body in print, so only the
 * labels reach the paper.
 */
export function PrintRegion(props: {
  label: string;
  plants: readonly LabelPlant[];
  format: LabelFormat;
}) {
  const { label, plants, format } = props;
  return createPortal(
    <section
      aria-label={label}
      data-format={format}
      data-print-labels
      className="hidden print:block"
    >
      <LabelSheet plants={plants} format={format} origin={window.location.origin} />
    </section>,
    document.body,
  );
}

/**
 * The format a print page starts with, and the callback that is told each choice (US-QS-32). The route gives both: it
 * reads and remembers the format on this device, so this module stays free of the storage helper (the page's chunk).
 */
export type LabelFormatProps = { format: LabelFormat; onFormat?: (format: LabelFormat) => void };

/** The chosen format, starting with the one given; a choice is passed on at once. */
export function useLabelFormatChoice(
  props: LabelFormatProps,
): [LabelFormat, (format: LabelFormat) => void] {
  const [format, setFormat] = useState<LabelFormat>(props.format);
  const choose = (next: LabelFormat) => {
    setFormat(next);
    props.onFormat?.(next);
  };
  return [format, choose];
}
