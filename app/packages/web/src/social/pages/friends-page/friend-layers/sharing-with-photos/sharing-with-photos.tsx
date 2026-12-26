import { useRequest } from "../../../../../shared/data";
import { loadPlantPhotos } from "../../../../api/plant-photos-api";
import { SharingSection } from "../sharing-section/sharing-section";

/**
 * The cached read of the keeper's own photos. It sits outside the key of the friends page (`["social", "friends"]`), so
 * the reload after a sharing write does not read every plant card again: a switch changes no photo.
 */
export const PLANT_PHOTOS_KEY = ["social", "plant-photos"] as const;

/**
 * The sharing section with the keeper's own photo on each switch row (US-QS-32, SG-LIST-03). The photos have their own
 * request, so the switches are there at once and the thumbnails follow; while it runs, and when it failed, the rows keep
 * the drawn placeholder (SG-PHOTO-02), and the switches work either way. It is rendered only while the layer is open.
 */
export function SharingWithPhotos(props: Parameters<typeof SharingSection>[0]) {
  const { api, token } = props;
  const photos = useRequest({
    queryKey: PLANT_PHOTOS_KEY,
    token,
    load: (t) => loadPlantPhotos(api, t),
  });
  return <SharingSection {...props} photos={photos.value} />;
}
