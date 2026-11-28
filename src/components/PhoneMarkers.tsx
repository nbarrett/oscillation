"use client";

import { useCallback } from "react";
import { usePhoneStore } from "@/stores/phone-store";
import { PHONE_ICON_OPTIONS, POI_COLOURS } from "@/stores/poi-icons";
import { api } from "@/lib/trpc/client";
import { type FetchedBounds } from "@/stores/poi-types";
import PoiMarkers from "./PoiMarkers";
import { useShallow } from "zustand/react/shallow";

export default function PhoneMarkers() {
  const trpcUtils = api.useUtils();
  const { phones, showPhones, phoneIconStyle, fetchedBounds, setPhones, setFetchedBounds, boundsContainedByFetched } = usePhoneStore(useShallow((s) => ({ phones: s.phones, showPhones: s.showPhones, phoneIconStyle: s.phoneIconStyle, fetchedBounds: s.fetchedBounds, setPhones: s.setPhones, setFetchedBounds: s.setFetchedBounds, boundsContainedByFetched: s.boundsContainedByFetched })));

  const fetchPhones = useCallback(
    (bounds: FetchedBounds) => trpcUtils.phones.inBounds.fetch(bounds),
    [trpcUtils]
  );

  return (
    <PoiMarkers
      label="Phones"
      colour={POI_COLOURS.phone}
      items={phones}
      show={showPhones}
      iconStyle={phoneIconStyle}
      iconOptions={PHONE_ICON_OPTIONS}
      fetchedBounds={fetchedBounds}
      boundsContainedByFetched={boundsContainedByFetched}
      setItems={setPhones}
      setFetchedBounds={setFetchedBounds}
      fetchItems={fetchPhones}
    />
  );
}
