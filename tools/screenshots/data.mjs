// Invented demo data for the README screenshots. Businesses, people and
// comments are made up; only cities and public landmarks are real, so no real
// business gets a rating it never earned.

export const USERS = { admin: "mila", members: ["jonas", "noor"] };
export const TEAM = "Portugal trip";

export const MAP = {
  default_map_center_lat: 38.7155,
  default_map_center_lng: -9.1455,
  // Pins cluster up to zoom 13, so stay just above it.
  default_map_zoom: 13.7,
  routes_enabled: true,
};

export const CATEGORIES = [
  { name: "Restaurant", color: "#c2410c", icon: "utensils" },
  { name: "Coffee", color: "#92400e", icon: "coffee" },
  { name: "Viewpoint", color: "#0f766e", icon: "camera" },
  { name: "Museum", color: "#6d28d9", icon: "landmark" },
  { name: "Park", color: "#15803d", icon: "tree-pine" },
  { name: "Hotel", color: "#1d4ed8", icon: "bed" },
  { name: "Bar", color: "#be185d", icon: "wine" },
];

const lisbon = (name, category, lat, lng, area, tags, notes, ratings = {}) => ({
  name, category, lat, lng, tags, notes, ratings, address: `${area}, Lisbon`, city: "Lisbon", country_code: "PT",
});
const elsewhere = (name, category, lat, lng, city, tags, notes, ratings = {}) => ({
  name, category, lat, lng, tags, notes, ratings, address: city, city, country_code: "PT",
});

export const PLACES = [
  elsewhere("Livraria do Canal", "Museum", 40.6405, -8.6538, "Aveiro", ["books"], "Small print museum above a bookshop."),
  elsewhere("Ribeira Rooms", "Hotel", 41.1413, -8.6146, "Porto", ["river"], "Ask for a room at the back."),
  elsewhere("Casa da Ponte", "Hotel", 40.2075, -8.4293, "Coimbra", ["quiet"], "Breakfast from 7:30."),
  elsewhere("Taberna do Cais", "Restaurant", 41.1404, -8.6095, "Porto", ["seafood", "dinner"], "Grilled sardines, cash only."),
  lisbon("Jardim da Estrela", "Park", 38.7143, -9.1597, "Estrela", ["kids", "shade"], "Bandstand, big trees and a kiosk.", { mila: 4, noor: 5 }),
  lisbon("Parque Eduardo VII", "Park", 38.7284, -9.1527, "Avenidas Novas", ["walk"], "Walk up for the view down the avenue.", { jonas: 4 }),
  lisbon("Galeria Azulejo Norte", "Museum", 38.7246, -9.1385, "Arroios", ["tiles", "rainy day"], "Tile workshop on Saturdays."),
  lisbon("Casa do Largo", "Hotel", 38.7124, -9.1372, "Baixa", ["central"], "Lift is tiny, pack light.", { mila: 4 }),
  lisbon("Bar Maré Baixa", "Bar", 38.7072, -9.1462, "Cais do Sodré", ["late"], "Vinho verde by the glass.", { jonas: 4, noor: 3 }),
  lisbon("Sala das Vinhas", "Bar", 38.7168, -9.1489, "Príncipe Real", ["wine", "cosy"], "Tasting flight on Thursdays."),
  lisbon("Oficina do Pão", "Coffee", 38.7203, -9.1452, "Avenida", ["breakfast"], "Sourdough sells out before eleven.", { mila: 5 }),
  lisbon("Café Andorinha", "Coffee", 38.7101, -9.1426, "Chiado", ["breakfast", "wifi"], "Best flat white of the trip.", { mila: 5, jonas: 4 }),
  lisbon("Miradouro da Graça", "Viewpoint", 38.7164, -9.1316, "Graça", ["sunset", "free"], "Come half an hour before sunset.", { mila: 5, jonas: 5, noor: 4 }),
  lisbon("Miradouro de Santa Luzia", "Viewpoint", 38.7115, -9.1303, "Alfama", ["free", "photo"], "Tiled terrace over the rooftops.", { noor: 5 }),
  lisbon("Cantina Limoeiro", "Restaurant", 38.7181, -9.1546, "Campo de Ourique", ["vegetarian", "lunch"], "Daily menu on the chalkboard."),
  {
    ...lisbon("Tasca da Figueira", "Restaurant", 38.7137, -9.1417, "Bairro Alto", ["dinner", "petiscos", "book ahead"],
      "Eight tables, no menu. Order the clams and whatever is on the grill. Book two days ahead for the weekend.",
      { mila: 5, jonas: 4, noor: 5 }),
    website: "https://tasca-da-figueira.example.com",
    comments: [
      ["jonas", "Sat at the counter and watched them cook. Go hungry."],
      ["noor", "Good vegetarian options if you mention it when booking."],
    ],
  },
];

export const DETAIL_PLACE = "Tasca da Figueira";

// `poi` links a node to a place above; the rest carry their own location.
// day_offset is the day within the stay before it; without one a stop falls
// on the day you leave.
export const ROUTE = {
  name: "Lisbon to Porto",
  nodes: [
    { kind: "stop", role: "start", name: "Lisbon Airport", lat: 38.7742, lng: -9.1342 },
    { kind: "stay", poi: "Casa do Largo", nights: 2 },
    { kind: "stop", poi: "Miradouro da Graça", day_offset: 0 },
    { kind: "stop", poi: "Café Andorinha", day_offset: 1 },
    { kind: "stop", poi: "Tasca da Figueira", day_offset: 1, notes: "Table for three at 20:00" },
    { kind: "stop", name: "Óbidos", lat: 39.3606, lng: -9.1575 },
    { kind: "stop", name: "Nazaré", lat: 39.6012, lng: -9.0701 },
    { kind: "stay", poi: "Casa da Ponte", nights: 1 },
    { kind: "stop", poi: "Livraria do Canal" },
    { kind: "stay", poi: "Ribeira Rooms", nights: 2 },
    { kind: "stop", poi: "Taberna do Cais", day_offset: 0 },
    { kind: "stop", role: "end", name: "Porto Airport", lat: 41.2421, lng: -8.6786 },
  ],
};

/** The next 10 May. Always ahead, so no day is shown as already past. */
export function routeStart(now = new Date()) {
  const year = now.getMonth() < 4 ? now.getFullYear() : now.getFullYear() + 1;
  return `${year}-05-10`;
}
