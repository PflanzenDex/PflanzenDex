/**
 * The names that tie a photo viewer to the thumbnail it grows from (US-QS-14, SG-MOTION-04). No imports, so the lazily loaded
 * route transition reads them without loading the viewer.
 */

/** The history state that says which photo is open: the entry of the viewer holds it, the entry below does not (US-QS-32). */
export const PHOTO_VIEWER_STATE = "photoViewer";
/** Set on the thumbnail of a photo (its value is the key of `usePhotoViewer`): the shared element the viewer grows from. */
export const PHOTO_THUMB_ATTR = "data-photo-thumb";
/** Set on the picture inside the open viewer: the shared element the thumbnail grows into. */
export const PHOTO_PICTURE_ATTR = "data-photo-picture";
