# Starting boards

Cambridge uses the tutorial area, Oxford and Canterbury the small area, and Grantchester the standard area. The location is the centre of the board. The server picks a nearby A/B road junction for the start and a separate road square between junctions for the finish. It checks for five distinct, connected staging squares. The lucky option also checks for railway stations and motorway junctions.

The three compressed extracts are derived from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, and distributed under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/). They contain selected places, railway and water lines, road bridges, ferries, power lines and boundaries. The snapshots have a replication timestamp of 11 December 2026 at 21:21 UTC. They contain no OS map tiles or OS road data. The game still needs access to OS Maps and Features. For other areas it requests features from Overpass.

## Refreshing the extracts

Download the PBF files from Geofabrik for [Cambridgeshire](https://download.geofabrik.de/europe/united-kingdom/england/cambridgeshire.html), [Oxfordshire](https://download.geofabrik.de/europe/united-kingdom/england/oxfordshire.html) and [Kent](https://download.geofabrik.de/europe/united-kingdom/england/kent.html). With Python and the osmium package installed, run these commands from the repository root.

```sh
python3 scripts/extract-boards.py cambridge cambridgeshire-latest.osm.pbf
python3 scripts/extract-boards.py oxford oxfordshire-latest.osm.pbf
python3 scripts/extract-boards.py canterbury kent-latest.osm.pbf
```

The Cambridge extract covers Grantchester as well. Keep the bounds in the extraction script and the server in sync. Recheck the suggested sizes against current road data and confirm the church IDs still refer to the same buildings after refreshing.

## Landmark checks

Many places of worship lack structural tags. The game uses explicit tags and known building IDs. It skips unknown churches. These references document the choices for the suggested areas.

| Area | Towers | Spires |
| --- | --- | --- |
| Cambridge and Grantchester | [Great St Mary’s](https://www.greatstmarys.org/plan-your-visit), [St Mary and St Michael](https://www.trumpingtonbellringers.org.uk/) | [Our Lady and the English Martyrs](https://olem.org.uk/), [St Andrew, Chesterton](https://historicengland.org.uk/listing/the-list/list-entry/1112541) |
| Oxford | [St Michael at the North Gate](https://ohct.org.uk/church/oxford-st-michael-at-the-north-gate/), [St Barnabas](https://www.sbarnabas.org.uk/) | [St Mary the Virgin, Oxford](https://www.universitychurch.ox.ac.uk/), [St Mary the Virgin, Kidlington](https://ohct.org.uk/church/kidlington-st-mary-the-virgin/) |
| Canterbury | [Canterbury Cathedral](https://www.canterbury-cathedral.org/worship/bell-ringing/), [St Martin’s](https://heritage.kent.gov.uk/Monument/MKE4496) | [St Peter’s, Bridge](https://heritage.kent.gov.uk/Monument/MKE5274) |

Crossings use the available line geometry, including bridge tags for railway obstructions. Simplified linework and missing tags can cause differences from a paper map. A coloured line crossing the boundary is counted by square and road class. Separate roads of the same class in one boundary square share that exit.
