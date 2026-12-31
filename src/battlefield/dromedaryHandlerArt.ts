export const WATER_DELIVERY_HANDLER_QUERY = 'water-delivery-handler';

const DROMEDARY_HANDLER_ART = {
  green: 'green-axe-dromedary',
  red: 'red-axe-dromedary',
} as const;

export type DromedaryHandlerArt =
  (typeof DROMEDARY_HANDLER_ART)[keyof typeof DROMEDARY_HANDLER_ART];

export function dromedaryHandlerArt(query: URLSearchParams): DromedaryHandlerArt {
  return query.get(WATER_DELIVERY_HANDLER_QUERY) === 'red'
    ? DROMEDARY_HANDLER_ART.red
    : DROMEDARY_HANDLER_ART.green;
}

export function isDromedaryHandlerArt(art: string | undefined): art is DromedaryHandlerArt {
  return art === DROMEDARY_HANDLER_ART.green || art === DROMEDARY_HANDLER_ART.red;
}
