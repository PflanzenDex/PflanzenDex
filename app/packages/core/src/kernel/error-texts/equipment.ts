// German texts of the equipment errors (epic EQU) and the location errors (US-ONB-02), kept apart so `error.ts` stays under the file size limit.
import { CORRECTION_ERROR_TEXTS } from "./catalog";

export const EQUIPMENT_ERROR_TEXTS = {
  ...CORRECTION_ERROR_TEXTS,
  "equipment.name_taken": "Dieses Gerät gibt es schon. Hänge „ – Regal 2“ o. Ä. an den Namen.",
  "equipment.not_found": "Dieses Gerät gibt es nicht. Lade die Liste neu.",
  "equipment.not_a_lamp":
    "Nur eine Lampe gehört zu einer Lichtzone. Dieses Gerät ist keine Lampe; es wurde nichts geändert.",
  "equipment.type_locked":
    "Die Art eines Geräts lässt sich nicht ändern. Lösche das Gerät und erfasse es neu; es wurde nichts geändert.",
  "equipment.in_use":
    "Dieser Topf hält gerade eine Pflanze. Setze die Pflanze zuerst in einen anderen Topf; es wurde nichts gelöscht.",
  "equipment.not_a_device":
    "Verbrauchsmaterial ist kein Gerät und hat keine Betriebsdaten oder Prüfungen. Es wurde nichts geändert.",
  "equipment.not_a_consumable":
    "Nur Verbrauchsmaterial hat einen Vorrat. Dieses Teil ist ein Gerät; es wurde nichts geändert.",
  "equipment.not_a_plant_agent":
    "Nur ein Pflanzenmittel lässt sich mit dem Mittel einer Behandlung verknüpfen. Es wurde nichts geändert.",
  "equipment.not_a_sensor":
    "Nur ein Sensor wird einer Pflanze oder einem Standort zugeordnet. Dieses Gerät ist kein Sensor; es wurde nichts geändert.",
  "equipment.target_unknown":
    "Diese Pflanze oder diesen Standort gibt es nicht. Lade die Auswahl neu.",
  "equipment.no_status": "Verbrauchsmaterial hat keinen Betriebszustand. Es wurde nichts geändert.",
  "equipment.pot_not_found":
    "Diesen Topf gibt es nicht, oder er ist nicht aktiv. Wähle einen anderen Topf oder lege einen neuen an.",
  "equipment.pot_taken":
    "Dieser Topf ist schon mit einer anderen Pflanze belegt. Wähle einen freien Topf; es wurde nichts geändert.",
  "equipment.not_a_plant":
    "Nur eine Pflanze steht in einem Topf. Topfe den Steckling zuerst ein, dann kannst du ihm einen Topf zuordnen.",
  "equipment.substrate_moved":
    "Substrat gehört jetzt in deinen Substrat-Vorrat, nicht zu den Geräten. Es wurde nichts gesichert.",
  "component_stock.not_found": "Diesen Vorrat gibt es nicht. Lade die Liste neu.",
  "component_stock.already_in_stock":
    "Diese Komponente steht schon in deinem Vorrat. Ändere dort den Stand.",
  "substrate_component.not_found": "Diese Komponente gibt es nicht. Lade die Liste neu.",
  "location.in_use":
    "Dieser Standort wird noch genutzt (Pflanzen, Pflegeprofile oder Sensoren) und kann nicht gelöscht werden. Ordne sie zuerst einem anderen Standort zu.",
  "location.not_empty":
    "Du hast schon Standorte. Die Voreinstellung ist nur für ein Konto ohne Standorte.",
} as const;
