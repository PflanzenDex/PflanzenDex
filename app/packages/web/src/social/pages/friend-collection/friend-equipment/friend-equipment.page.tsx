import { useCallback } from "react";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { useRequest } from "../../../../shared/data";
import { loadFriendEquipment } from "../../../api/friends-api";
import { nameOf } from "../../../parts/request-list/request-list";
import table from "../../../social.de.json";
import { collectionTitle } from "../friend-collection";
import { FriendEquipment } from "./friend-equipment";

const t = texts(table);

/**
 * The devices of one friend as a pushed page (`/friends/<friendId>/devices`, US-EQU-12, US-QS-32, HIG): the chevron back to the
 * friend's collection, the one heading that names the friend once the data is there, and the list under it. Its request is the
 * one the list reads, so the heading and the list share one cached copy.
 */
export function FriendEquipmentPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  friendId: string;
}) {
  const { api, friendId } = props;
  const load = useCallback((tk: string) => loadFriendEquipment(api, tk, friendId), [api, friendId]);
  const loaded = useRequest({
    queryKey: ["social", "friend-equipment", friendId],
    token: props.token,
    load,
  });
  const name = nameOf(loaded.value?.friend.name ?? null);
  return (
    <FullView
      headingId="friend-devices-title"
      title={
        loaded.value === undefined
          ? t("friendCollection.devices")
          : t("friendCollection.devicesOf", { name })
      }
      back={{
        label: t("friendEquipment.back", {
          title: collectionTitle(loaded.value?.friend.name ?? null),
        }),
        to: `${PATHS.friends}/${encodeURIComponent(friendId)}`,
      }}
    >
      <FriendEquipment api={api} token={props.token} friendId={friendId} name={name} />
    </FullView>
  );
}
