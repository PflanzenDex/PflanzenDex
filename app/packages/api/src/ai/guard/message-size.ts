// How large a message of the AI client may be. Only the photo of a measurement (US-KI-14) needs more than a small text: its
// limit is the one of the upload as base64. Both apply behind the guard, so nobody without a valid token makes the server
// hold a large message.
import { PHOTO_WRITE } from "@pflanzendex/core";
import { IMAGE_TEXT_MAX } from "../drafts/photo-input";

/** 1 MiB per message (assumption: a draft is far smaller). */
export const MESSAGE_MAX = 1024 * 1024;
/** A message with a photo: the largest image and the space of any other message around it. */
export const PHOTO_MESSAGE_MAX = IMAGE_TEXT_MAX + MESSAGE_MAX;

/** The largest message a call of this operation may have. */
export const messageMax = (operation: unknown) =>
  operation === PHOTO_WRITE ? PHOTO_MESSAGE_MAX : MESSAGE_MAX;
